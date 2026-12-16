import os
from pathlib import Path
from uuid import UUID

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Response, status
from pydantic import BaseModel, Field, field_validator

load_dotenv(Path(__file__).with_name(".env.local"))

app = FastAPI(title="Cloudnote API", version="1.0.0")

NOTE_COLUMNS = "id,user_id,title,content"


class NoteInput(BaseModel):
    title: str = Field(max_length=200)
    content: str = Field(max_length=100_000)

    @field_validator("title")
    @classmethod
    def normalize_title(cls, value: str) -> str:
        return value.strip() or "Untitled note"


class Note(NoteInput):
    id: UUID
    user_id: UUID


def require_bearer_token(authorization: str | None) -> str:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise HTTPException(
            status_code=401,
            detail="Sign in first to access your notes.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return token.strip()


def supabase_config() -> tuple[str, str]:
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY")
    if not url or not key:
        raise HTTPException(503, "Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.")
    return url.rstrip("/"), key


def supabase_service_role_key() -> str:
    key = os.getenv("SUPABASE_SECRET_KEY") or os.getenv(
        "SUPABASE_SERVICE_ROLE_KEY"
    )
    if not key:
        raise HTTPException(
            503,
            "Set SUPABASE_SECRET_KEY to enable account deletion.",
        )
    return key


async def notes_request(
    method: str,
    authorization: str | None,
    *,
    params: dict[str, str] | None = None,
    payload: dict[str, str] | None = None,
    prefer: str | None = None,
) -> object:
    token = require_bearer_token(authorization)
    url, key = supabase_config()
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {token}",
        "Accept": "application/json",
    }
    if payload is not None:
        headers["Content-Type"] = "application/json"
    if prefer is not None:
        headers["Prefer"] = prefer

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.request(
                method,
                f"{url}/rest/v1/notes",
                params=params,
                json=payload,
                headers=headers,
            )
    except httpx.RequestError as error:
        raise HTTPException(502, "Could not connect to the Supabase database.") from error

    if response.status_code in (401, 403):
        raise HTTPException(401, "Supabase rejected the session.")

    if not response.is_success:
        try:
            detail = response.json()
        except ValueError:
            detail = None
        if (
            response.status_code == 404
            and isinstance(detail, dict)
            and detail.get("code") == "PGRST205"
        ):
            raise HTTPException(
                503,
                "The notes table is missing from Supabase. Create it before using notes.",
            )
        if isinstance(detail, dict) and isinstance(detail.get("message"), str):
            code = detail.get("code")
            code_label = f" ({code})" if isinstance(code, str) else ""
            raise HTTPException(
                502,
                f"Supabase Database error{code_label}: {detail['message']}",
            )
        raise HTTPException(
            502, f"Supabase Database returned status {response.status_code}."
        )

    try:
        return response.json()
    except ValueError as error:
        raise HTTPException(502, "Supabase Database returned an invalid response.") from error


def note_rows(value: object) -> list[Note]:
    if not isinstance(value, list):
        raise HTTPException(502, "Supabase Database returned an invalid notes list.")
    try:
        return [Note.model_validate(row) for row in value]
    except ValueError as error:
        raise HTTPException(502, "Supabase Database returned an invalid note.") from error


def note_row(value: object) -> Note:
    rows = note_rows(value)
    if not rows:
        raise HTTPException(404, "Note not found.")
    return rows[0]


def health_check() -> dict[str, str]:
    return {"message": "Cloudnote API is running"}


@app.post("/notes", response_model=Note, status_code=status.HTTP_201_CREATED)
async def create_note(
    note: NoteInput, authorization: str | None = Header(default=None)
) -> Note:
    result = await notes_request(
        "POST",
        authorization,
        params={"select": NOTE_COLUMNS},
        payload=note.model_dump(),
        prefer="return=representation",
    )
    return note_row(result)


@app.get("/notes", response_model=list[Note])
async def list_notes(authorization: str | None = Header(default=None)) -> list[Note]:
    result = await notes_request(
        "GET",
        authorization,
        params={"select": NOTE_COLUMNS},
    )
    return note_rows(result)


@app.get("/notes/{note_id}", response_model=Note)
async def get_note(
    note_id: UUID, authorization: str | None = Header(default=None)
) -> Note:
    result = await notes_request(
        "GET",
        authorization,
        params={"select": NOTE_COLUMNS, "id": f"eq.{note_id}", "limit": "1"},
    )
    return note_row(result)


@app.put("/notes/{note_id}", response_model=Note)
async def update_note(
    note_id: UUID,
    note: NoteInput,
    authorization: str | None = Header(default=None),
) -> Note:
    result = await notes_request(
        "PATCH",
        authorization,
        params={"select": NOTE_COLUMNS, "id": f"eq.{note_id}"},
        payload=note.model_dump(),
        prefer="return=representation",
    )
    return note_row(result)


@app.delete("/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_note(
    note_id: UUID, authorization: str | None = Header(default=None)
) -> Response:
    result = await notes_request(
        "DELETE",
        authorization,
        params={"select": "id", "id": f"eq.{note_id}"},
        prefer="return=representation",
    )
    if not isinstance(result, list):
        raise HTTPException(502, "Supabase Database returned an invalid delete response.")
    if not result:
        raise HTTPException(404, "Note not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account(authorization: str | None = Header(default=None)) -> Response:
    token = require_bearer_token(authorization)
    url, publishable_key = supabase_config()
    service_role_key = supabase_service_role_key()

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            user_response = await client.request(
                "GET",
                f"{url}/auth/v1/user",
                headers={
                    "apikey": publishable_key,
                    "Authorization": f"Bearer {token}",
                },
            )
            if user_response.status_code in (401, 403):
                raise HTTPException(401, "Supabase rejected the session.")
            if not user_response.is_success:
                raise HTTPException(
                    502,
                    f"Supabase Auth returned status {user_response.status_code}.",
                )

            try:
                user_data = user_response.json()
                if not isinstance(user_data, dict) or not isinstance(
                    user_data.get("id"), str
                ):
                    raise ValueError("Missing user ID.")
                user_id = UUID(user_data["id"])
            except (ValueError, TypeError) as error:
                raise HTTPException(502, "Supabase Auth returned an invalid user.") from error

            admin_headers = {
                "apikey": service_role_key,
                "Authorization": f"Bearer {service_role_key}",
            }
            notes_response = await client.request(
                "DELETE",
                f"{url}/rest/v1/notes",
                params={"user_id": f"eq.{user_id}"},
                headers={**admin_headers, "Prefer": "return=minimal"},
            )
            if not notes_response.is_success:
                if notes_response.status_code in (401, 403):
                    raise HTTPException(
                        503,
                        "Supabase rejected the server service-role key.",
                    )
                raise HTTPException(
                    502,
                    "Could not delete account notes "
                    f"(database status {notes_response.status_code}).",
                )

            delete_response = await client.request(
                "DELETE",
                f"{url}/auth/v1/admin/users/{user_id}",
                headers=admin_headers,
            )
            if delete_response.status_code in (401, 403):
                raise HTTPException(
                    503,
                    "Supabase rejected the server service-role key. Account notes were deleted, "
                    "but the account remains.",
                )
            if not delete_response.is_success:
                raise HTTPException(
                    502,
                    "Supabase could not delete the account (Auth status "
                    f"{delete_response.status_code}). Account notes were deleted.",
                )
    except httpx.RequestError as error:
        raise HTTPException(
            502,
            "Could not complete the account deletion request. Check the account and notes "
            "in Supabase before retrying.",
        ) from error

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


FRONTEND_DIRECTORY = Path(__file__).with_name("frontend-dist")
if FRONTEND_DIRECTORY.is_dir():
    app.frontend("/", directory=str(FRONTEND_DIRECTORY))
else:
    app.add_api_route("/", health_check, methods=["GET"])
