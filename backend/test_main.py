from collections.abc import Iterator
from uuid import UUID

import httpx
import pytest
from fastapi.testclient import TestClient

import main

NOTE_ID = UUID("87c51023-7815-4e2c-85b2-9802e0f47443")
USER_ID = UUID("633754d1-6dde-40de-bda2-53287810e7aa")
NOTE_ROW = {
    "id": str(NOTE_ID),
    "user_id": str(USER_ID),
    "title": "Test note",
    "content": "Note body",
}


class FakeResponse:
    def __init__(self, status_code: int, data: object):
        self.status_code = status_code
        self._data = data
        self.is_success = 200 <= status_code < 300

    def json(self) -> object:
        return self._data


class FakeAsyncClient:
    response: FakeResponse
    responses: list[FakeResponse] | None = None
    requests: list[tuple[tuple[object, ...], dict[str, object]]] = []
    request_args: tuple[object, ...] | None = None
    request_kwargs: dict[str, object] | None = None

    def __init__(self, *, timeout: int):
        assert timeout == 10

    async def __aenter__(self) -> "FakeAsyncClient":
        return self

    async def __aexit__(self, *_: object) -> None:
        return None

    async def request(self, *args: object, **kwargs: object) -> FakeResponse:
        type(self).request_args = args
        type(self).request_kwargs = kwargs
        type(self).requests.append((args, kwargs))
        if type(self).responses is not None:
            return type(self).responses.pop(0)
        return type(self).response


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setattr(main, "supabase_config", lambda: ("https://supabase.test", "publishable"))
    monkeypatch.setattr(main, "supabase_service_role_key", lambda: "service-role")
    monkeypatch.setattr(httpx, "AsyncClient", FakeAsyncClient)
    FakeAsyncClient.responses = None
    FakeAsyncClient.requests = []
    FakeAsyncClient.request_args = None
    FakeAsyncClient.request_kwargs = None
    with TestClient(main.app) as test_client:
        yield test_client


def test_supabase_service_role_key_accepts_secret_key(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "secret-key")

    assert main.supabase_service_role_key() == "secret-key"


def test_create_note_sends_session_token_and_returns_note(client: TestClient) -> None:
    FakeAsyncClient.response = FakeResponse(201, [NOTE_ROW])

    response = client.post(
        "/notes",
        headers={"Authorization": "Bearer user-session-token"},
        json={"title": "Test note", "content": "Note body"},
    )

    assert response.status_code == 201
    assert response.json() == NOTE_ROW
    assert FakeAsyncClient.request_args == ("POST", "https://supabase.test/rest/v1/notes")
    assert FakeAsyncClient.request_kwargs is not None
    assert FakeAsyncClient.request_kwargs["headers"] == {
        "apikey": "publishable",
        "Authorization": "Bearer user-session-token",
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }
    assert FakeAsyncClient.request_kwargs["json"] == {
        "title": "Test note",
        "content": "Note body",
    }


def test_list_notes_requests_note_fields(client: TestClient) -> None:
    FakeAsyncClient.response = FakeResponse(200, [NOTE_ROW])

    response = client.get("/notes", headers={"Authorization": "Bearer session"})

    assert response.status_code == 200
    assert response.json() == [NOTE_ROW]
    assert FakeAsyncClient.request_kwargs is not None
    assert FakeAsyncClient.request_kwargs["params"] == {
        "select": main.NOTE_COLUMNS,
    }


def test_get_note_filters_by_id(client: TestClient) -> None:
    FakeAsyncClient.response = FakeResponse(200, [NOTE_ROW])

    response = client.get(
        f"/notes/{NOTE_ID}", headers={"Authorization": "Bearer session"}
    )

    assert response.status_code == 200
    assert response.json() == NOTE_ROW
    assert FakeAsyncClient.request_kwargs is not None
    assert FakeAsyncClient.request_kwargs["params"] == {
        "select": main.NOTE_COLUMNS,
        "id": f"eq.{NOTE_ID}",
        "limit": "1",
    }


def test_update_missing_note_returns_not_found(client: TestClient) -> None:
    FakeAsyncClient.response = FakeResponse(200, [])

    response = client.put(
        f"/notes/{NOTE_ID}",
        headers={"Authorization": "Bearer session"},
        json={"title": "Updated", "content": "Updated body"},
    )

    assert response.status_code == 404
    assert FakeAsyncClient.request_args is not None
    assert FakeAsyncClient.request_args[0] == "PATCH"
    assert FakeAsyncClient.request_kwargs is not None
    payload = FakeAsyncClient.request_kwargs["json"]
    assert isinstance(payload, dict)
    assert payload["title"] == "Updated"
    assert payload["content"] == "Updated body"


def test_delete_note_returns_no_content(client: TestClient) -> None:
    FakeAsyncClient.response = FakeResponse(200, [{"id": str(NOTE_ID)}])

    response = client.delete(
        f"/notes/{NOTE_ID}", headers={"Authorization": "Bearer session"}
    )

    assert response.status_code == 204
    assert response.content == b""


def test_notes_require_a_bearer_token(client: TestClient) -> None:
    response = client.get("/notes")

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_delete_account_removes_authenticated_users_notes_and_account(
    client: TestClient,
) -> None:
    FakeAsyncClient.responses = [
        FakeResponse(200, {"id": str(USER_ID)}),
        FakeResponse(204, None),
        FakeResponse(200, {"id": str(USER_ID)}),
    ]

    response = client.delete(
        "/account",
        headers={"Authorization": "Bearer user-session-token"},
    )

    assert response.status_code == 204
    assert len(FakeAsyncClient.requests) == 3
    user_request, notes_request, account_request = FakeAsyncClient.requests
    assert user_request[0] == ("GET", "https://supabase.test/auth/v1/user")
    assert user_request[1]["headers"] == {
        "apikey": "publishable",
        "Authorization": "Bearer user-session-token",
    }
    assert notes_request[0] == ("DELETE", "https://supabase.test/rest/v1/notes")
    assert notes_request[1]["params"] == {"user_id": f"eq.{USER_ID}"}
    assert notes_request[1]["headers"] == {
        "apikey": "service-role",
        "Authorization": "Bearer service-role",
        "Prefer": "return=minimal",
    }
    assert account_request[0] == (
        "DELETE",
        f"https://supabase.test/auth/v1/admin/users/{USER_ID}",
    )


def test_delete_account_rejects_invalid_session_without_deleting_data(
    client: TestClient,
) -> None:
    FakeAsyncClient.responses = [FakeResponse(401, {"message": "Invalid token"})]

    response = client.delete(
        "/account",
        headers={"Authorization": "Bearer invalid-token"},
    )

    assert response.status_code == 401
    assert len(FakeAsyncClient.requests) == 1


def test_delete_account_stops_if_notes_cannot_be_deleted(client: TestClient) -> None:
    FakeAsyncClient.responses = [
        FakeResponse(200, {"id": str(USER_ID)}),
        FakeResponse(500, {"message": "Database unavailable"}),
    ]

    response = client.delete(
        "/account",
        headers={"Authorization": "Bearer user-session-token"},
    )

    assert response.status_code == 502
    assert "Could not delete account notes" in response.json()["detail"]
    assert len(FakeAsyncClient.requests) == 2


def test_delete_account_reports_partial_failure_if_auth_deletion_fails(
    client: TestClient,
) -> None:
    FakeAsyncClient.responses = [
        FakeResponse(200, {"id": str(USER_ID)}),
        FakeResponse(204, None),
        FakeResponse(500, {"message": "Auth unavailable"}),
    ]

    response = client.delete(
        "/account",
        headers={"Authorization": "Bearer user-session-token"},
    )

    assert response.status_code == 502
    assert "Account notes were deleted" in response.json()["detail"]


def test_health_endpoint_is_public(client: TestClient) -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.parametrize(
    ("payload", "error_field"),
    [
        ({"title": "x" * 201, "content": "Note body"}, "title"),
        ({"title": "Test note", "content": "x" * 100_001}, "content"),
    ],
)
def test_create_note_rejects_invalid_lengths(
    client: TestClient,
    payload: dict[str, str],
    error_field: str,
) -> None:
    response = client.post(
        "/notes",
        headers={"Authorization": "Bearer user-session-token"},
        json=payload,
    )

    assert response.status_code == 422
    assert any(error["loc"][-1] == error_field for error in response.json()["detail"])


def test_create_note_normalizes_an_empty_title(client: TestClient) -> None:
    FakeAsyncClient.response = FakeResponse(
        201,
        [{**NOTE_ROW, "title": "Untitled note"}],
    )

    response = client.post(
        "/notes",
        headers={"Authorization": "Bearer user-session-token"},
        json={"title": "  ", "content": "Note body"},
    )

    assert response.status_code == 201
    assert FakeAsyncClient.request_kwargs is not None
    assert FakeAsyncClient.request_kwargs["json"] == {
        "title": "Untitled note",
        "content": "Note body",
    }


def test_database_error_message_is_reported_to_client(client: TestClient) -> None:
    FakeAsyncClient.response = FakeResponse(
        400,
        {"code": "42703", "message": "column notes.user_id does not exist"},
    )

    response = client.get("/notes", headers={"Authorization": "Bearer session"})

    assert response.status_code == 502
    assert response.json()["detail"] == (
        "Supabase Database error (42703): column notes.user_id does not exist"
    )


def test_supabase_notes_schema_is_ready() -> None:
    try:
        url, key = main.supabase_config()
    except main.HTTPException as error:
        pytest.skip(error.detail)

    with httpx.Client(timeout=10) as database:
        response = database.get(
            f"{url}/rest/v1/notes",
            params={
                "select": "id,user_id,title,content",
                "limit": "0",
            },
            headers={"apikey": key, "Accept": "application/json"},
        )

    assert response.status_code == 200, (
        "The Supabase notes table needs id, user_id, title, and content columns."
    )
    assert isinstance(response.json(), list)
