"""
Security infrastructure for KriyoConnect.

Provides JWT management, password hashing, encryption, and API key handling.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from jose import jwt
from jose.exceptions import JWTError
from passlib.context import CryptContext

from kriyo_shared.infrastructure.config import SecurityConfig


# =============================================================================
# Password Hashing
# =============================================================================

_pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


class PasswordHasher:
    """Password hashing using bcrypt."""

    @staticmethod
    def hash(password: str) -> str:
        """Hash a password."""
        return _pwd_context.hash(password)

    @staticmethod
    def verify(plain_password: str, hashed_password: str) -> bool:
        """Verify a password against hash."""
        return _pwd_context.verify(plain_password, hashed_password)

    @staticmethod
    def needs_rehash(hashed_password: str) -> bool:
        """Check if hash needs rehashing."""
        return _pwd_context.needs_rehash(hashed_password)


# =============================================================================
# JWT Management
# =============================================================================

@dataclass
class TokenPair:
    """Access and refresh token pair."""

    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int = 1800  # 30 minutes


@dataclass
class TokenPayload:
    """Decoded JWT payload."""

    sub: str  # User ID
    tenant_id: str | None = None
    branch_id: str | None = None
    roles: list[str] = None
    permissions: list[str] = None
    session_id: str | None = None
    type: str = "access"  # access or refresh
    exp: int = 0
    iat: int = 0
    jti: str = ""

    def __post_init__(self):
        if self.roles is None:
            self.roles = []
        if self.permissions is None:
            self.permissions = []


class JWTManager:
    """JWT token management with RS256 signing."""

    def __init__(self, config: SecurityConfig):
        self._config = config
        self._private_key = config.jwt_private_key
        self._public_key = config.jwt_public_key
        self._algorithm = config.jwt_algorithm
        self._access_token_ttl = config.access_token_expire_minutes * 60
        self._refresh_token_ttl = config.refresh_token_expire_days * 86400
        self._issuer = config.jwt_issuer
        self._audience = config.jwt_audience

    def create_access_token(
        self,
        subject: str,
        tenant_id: str | None = None,
        branch_id: str | None = None,
        roles: list[str] | None = None,
        permissions: list[str] | None = None,
        session_id: str | None = None,
        additional_claims: dict[str, Any] | None = None,
    ) -> str:
        """Create an access token."""
        now = int(time.time())
        payload = {
            "sub": subject,
            "tenant_id": tenant_id,
            "branch_id": branch_id,
            "roles": roles or [],
            "permissions": permissions or [],
            "session_id": session_id,
            "type": "access",
            "iat": now,
            "exp": now + self._access_token_ttl,
            "iss": self._issuer,
            "aud": self._audience,
            "jti": secrets.token_urlsafe(16),
        }
        if additional_claims:
            payload.update(additional_claims)
        return jwt.encode(payload, self._private_key, algorithm=self._algorithm)

    def create_refresh_token(
        self,
        subject: str,
        session_id: str | None = None,
        additional_claims: dict[str, Any] | None = None,
    ) -> str:
        """Create a refresh token."""
        now = int(time.time())
        payload = {
            "sub": subject,
            "session_id": session_id,
            "type": "refresh",
            "iat": now,
            "exp": now + self._refresh_token_ttl,
            "iss": self._issuer,
            "aud": self._audience,
            "jti": secrets.token_urlsafe(16),
        }
        if additional_claims:
            payload.update(additional_claims)
        return jwt.encode(payload, self._private_key, algorithm=self._algorithm)

    def create_token_pair(
        self,
        subject: str,
        tenant_id: str | None = None,
        branch_id: str | None = None,
        roles: list[str] | None = None,
        permissions: list[str] | None = None,
        session_id: str | None = None,
    ) -> TokenPair:
        """Create access and refresh token pair."""
        return TokenPair(
            access_token=self.create_access_token(
                subject, tenant_id, branch_id, roles, permissions, session_id
            ),
            refresh_token=self.create_refresh_token(subject, session_id),
            expires_in=self._access_token_ttl,
        )

    def decode_token(self, token: str, token_type: str = "access") -> TokenPayload:
        """Decode and validate a token."""
        try:
            payload = jwt.decode(
                token,
                self._public_key,
                algorithms=[self._algorithm],
                audience=self._audience,
                issuer=self._issuer,
            )

            if payload.get("type") != token_type:
                raise JWTError(f"Invalid token type: expected {token_type}")

            return TokenPayload(**payload)

        except JWTError as e:
            raise JWTError(f"Invalid token: {e}") from e

    def verify_token(self, token: str, token_type: str = "access") -> bool:
        """Verify a token without decoding."""
        try:
            self.decode_token(token, token_type)
            return True
        except JWTError:
            return False

    def get_token_claims(self, token: str) -> dict[str, Any] | None:
        """Get token claims without verification (for debugging)."""
        try:
            return jwt.get_unverified_claims(token)
        except JWTError:
            return None

    def is_token_expired(self, token: str) -> bool:
        """Check if token is expired."""
        claims = self.get_token_claims(token)
        if not claims:
            return True
        exp = claims.get("exp", 0)
        return exp < time.time()

    def refresh_access_token(self, refresh_token: str) -> str | None:
        """Create new access token from valid refresh token."""
        try:
            payload = self.decode_token(refresh_token, "refresh")
            return self.create_access_token(
                subject=payload.sub,
                tenant_id=payload.tenant_id,
                branch_id=payload.branch_id,
                roles=payload.roles,
                permissions=payload.permissions,
                session_id=payload.session_id,
            )
        except JWTError:
            return None


# =============================================================================
# Encryption Service
# =============================================================================

class EncryptionService:
    """Symmetric encryption using Fernet (AES-256)."""

    def __init__(self, key: bytes | None = None):
        if key is None:
            key = Fernet.generate_key()
        self._fernet = Fernet(key)

    @classmethod
    def from_password(cls, password: str, salt: bytes | None = None) -> EncryptionService:
        """Create encryption service from password."""
        if salt is None:
            salt = secrets.token_bytes(16)
        kdf = PBKDF2HMAC(
            algorithm=hashes.SHA256(),
            length=32,
            salt=salt,
            iterations=100000,
        )
        key = base64.urlsafe_b64encode(kdf.derive(password.encode()))
        return cls(key)

    def encrypt(self, data: str | bytes) -> str:
        """Encrypt data and return base64 string."""
        if isinstance(data, str):
            data = data.encode()
        encrypted = self._fernet.encrypt(data)
        return base64.urlsafe_b64encode(encrypted).decode()

    def decrypt(self, encrypted_data: str) -> str:
        """Decrypt base64 string and return string."""
        decoded = base64.urlsafe_b64decode(encrypted_data.encode())
        decrypted = self._fernet.decrypt(decoded)
        return decrypted.decode()

    def encrypt_bytes(self, data: bytes) -> bytes:
        """Encrypt bytes and return bytes."""
        return self._fernet.encrypt(data)

    def decrypt_bytes(self, encrypted_data: bytes) -> bytes:
        """Decrypt bytes and return bytes."""
        return self._fernet.decrypt(encrypted_data)

    @property
    def key(self) -> bytes:
        """Get the encryption key."""
        return self._fernet._signing_key + self._fernet._encryption_key


# =============================================================================
# API Key Management
# =============================================================================

@dataclass
class APIKey:
    """API Key with metadata."""

    key: str  # The actual key (only shown once)
    key_hash: str  # Hashed version for storage
    prefix: str  # First 8 chars for identification
    name: str
    tenant_id: str
    scopes: list[str]
    expires_at: datetime | None
    created_at: datetime
    last_used_at: datetime | None = None

    @classmethod
    def generate(cls, name: str, tenant_id: str, scopes: list[str], expires_days: int | None = None) -> APIKey:
        """Generate a new API key."""
        raw_key = secrets.token_urlsafe(32)
        prefix = raw_key[:8]
        key_hash = cls._hash_key(raw_key)

        expires_at = None
        if expires_days:
            expires_at = datetime.now(timezone.utc) + timedelta(days=expires_days)

        return cls(
            key=raw_key,
            key_hash=key_hash,
            prefix=prefix,
            name=name,
            tenant_id=tenant_id,
            scopes=scopes,
            expires_at=expires_at,
            created_at=datetime.now(timezone.utc),
        )

    @staticmethod
    def _hash_key(key: str) -> str:
        """Hash API key for storage."""
        return hashlib.sha256(key.encode()).hexdigest()

    def verify(self, key: str) -> bool:
        """Verify a raw key against stored hash."""
        return hmac.compare_digest(self._hash_key(key), self.key_hash)

    def is_expired(self) -> bool:
        """Check if key is expired."""
        if self.expires_at is None:
            return False
        return datetime.now(timezone.utc) > self.expires_at

    def to_dict(self, include_key: bool = False) -> dict[str, Any]:
        """Convert to dictionary."""
        data = {
            "prefix": self.prefix,
            "name": self.name,
            "tenant_id": self.tenant_id,
            "scopes": self.scopes,
            "expires_at": self.expires_at.isoformat() if self.expires_at else None,
            "created_at": self.created_at.isoformat(),
            "last_used_at": self.last_used_at.isoformat() if self.last_used_at else None,
        }
        if include_key:
            data["key"] = self.key
        return data


# =============================================================================
# HMAC Signature Verification
# =============================================================================

class SignatureVerifier:
    """HMAC signature verification for webhooks."""

    def __init__(self, secret: str):
        self._secret = secret.encode()

    def verify(self, payload: bytes, signature: str, algorithm: str = "sha256") -> bool:
        """Verify HMAC signature."""
        if algorithm == "sha256":
            expected = hmac.new(self._secret, payload, hashlib.sha256).hexdigest()
        elif algorithm == "sha1":
            expected = hmac.new(self._secret, payload, hashlib.sha1).hexdigest()
        else:
            raise ValueError(f"Unsupported algorithm: {algorithm}")

        # Handle different signature formats
        if signature.startswith("sha256="):
            signature = signature[7:]
        elif signature.startswith("sha1="):
            signature = signature[5:]

        return hmac.compare_digest(expected, signature)

    def sign(self, payload: bytes, algorithm: str = "sha256") -> str:
        """Generate HMAC signature."""
        if algorithm == "sha256":
            return hmac.new(self._secret, payload, hashlib.sha256).hexdigest()
        elif algorithm == "sha1":
            return hmac.new(self._secret, payload, hashlib.sha1).hexdigest()
        raise ValueError(f"Unsupported algorithm: {algorithm}")


# =============================================================================
# Rate Limiting
# =============================================================================

@dataclass
class RateLimitConfig:
    """Rate limit configuration."""

    requests: int
    window_seconds: int
    block_seconds: int = 0  # 0 = no blocking, just rate limit


class RateLimiter:
    """Token bucket rate limiter using Redis."""

    def __init__(self, redis_client, config: RateLimitConfig):
        self._redis = redis_client
        self._config = config

    async def check_limit(self, key: str) -> tuple[bool, dict[str, Any]]:
        """
        Check if request is within rate limit.

        Returns:
            Tuple of (allowed, info_dict)
        """
        now = time.time()
        window_start = now - self._config.window_seconds

        pipe = self._redis.pipeline()
        pipe.zremrangebyscore(key, 0, window_start)
        pipe.zcard(key)
        pipe.zadd(key, {str(now): now})
        pipe.expire(key, self._config.window_seconds + 1)
        results = await pipe.execute()

        current_count = results[1]

        if current_count >= self._config.requests:
            # Rate limited
            ttl = await self._redis.ttl(key)
            retry_after = max(0, int(ttl))
            return False, {
                "allowed": False,
                "limit": self._config.requests,
                "remaining": 0,
                "reset_in": retry_after,
                "retry_after": retry_after,
            }

        return True, {
            "allowed": True,
            "limit": self._config.requests,
            "remaining": self._config.requests - current_count - 1,
            "reset_in": self._config.window_seconds,
        }

    async def reset(self, key: str) -> bool:
        """Reset rate limit for key."""
        return await self._redis.delete(key) > 0