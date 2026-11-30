"""Login check and signed tokens. No web-framework imports so it's easy to test."""
import hmac

from itsdangerous import BadSignature, URLSafeTimedSerializer

_SALT = "order-tracker-auth"


def check_password(users: dict[str, str], username: str, password: str) -> str | None:
    """Return the normalized username if the credentials match, else None."""
    name = username.strip().lower()
    expected = users.get(name)
    # Always run a constant-time compare, even for unknown users.
    matches = hmac.compare_digest((expected or "").encode(), password.encode())
    return name if expected is not None and matches else None


def make_token(secret: str, username: str) -> str:
    return URLSafeTimedSerializer(secret, salt=_SALT).dumps({"u": username})


def read_token(secret: str, token: str, max_age: int) -> str | None:
    try:
        data = URLSafeTimedSerializer(secret, salt=_SALT).loads(token, max_age=max_age)
    except BadSignature:  # also covers expired tokens
        return None
    return data.get("u") if isinstance(data, dict) else None
