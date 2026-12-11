from collections.abc import Iterator
from uuid import UUID

import httpx
import pytest
from fastapi.testclient import TestClient

import main

NOTE_ID = UUID("87c51023-7815-4e2c-85b2-9802e0f47443")
USER_ID = UUID("633754d1-6dde-40de-bda2-53287810e7aa")
TIMESTAMP = "2026-12-11T00:00:00Z"
NOTE_ROW = {
    "id": str(NOTE_ID),
    "user_id": str(USER_ID),
    "title": "Test note",
    "content": "Note body",
    "created_at": TIMESTAMP,
    "updated_at": TIMESTAMP,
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
        return type(self).response


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setattr(main, "supabase_config", lambda: ("https://supabase.test", "publishable"))
    monkeypatch.setattr(httpx, "AsyncClient", FakeAsyncClient)
    with TestClient(main.app) as test_client:
        yield test_client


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


def test_list_notes_orders_by_updated_time(client: TestClient) -> None:
    FakeAsyncClient.response = FakeResponse(200, [NOTE_ROW])

    response = client.get("/notes", headers={"Authorization": "Bearer session"})

    assert response.status_code == 200
    assert response.json() == [NOTE_ROW]
    assert FakeAsyncClient.request_kwargs is not None
    assert FakeAsyncClient.request_kwargs["params"] == {
        "select": main.NOTE_COLUMNS,
        "order": "updated_at.desc",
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
    assert isinstance(payload["updated_at"], str)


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


def test_supabase_notes_table_is_reachable() -> None:
    try:
        url, key = main.supabase_config()
    except main.HTTPException as error:
        pytest.skip(error.detail)

    with httpx.Client(timeout=10) as database:
        response = database.get(
            f"{url}/rest/v1/notes",
            params={"select": "id", "limit": "1"},
            headers={"apikey": key, "Accept": "application/json"},
        )

    assert response.status_code == 200, (
        "Supabase notes table is not reachable with the configured publishable key."
    )
    assert isinstance(response.json(), list)
