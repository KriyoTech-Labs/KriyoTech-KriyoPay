"""
Value Objects for KriyoConnect Domain.

Immutable objects that represent descriptive aspects of the domain
with no conceptual identity. They are compared by value, not identity.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
from enum import Enum
from typing import Annotated, Any

from pydantic import (
    AfterValidator,
    BeforeValidator,
    Field,
    PlainSerializer,
    WithJsonSchema,
)
from pydantic.functional_validators import field_validator, model_validator


# =============================================================================
# Currency & Money
# =============================================================================

class Currency(str, Enum):
    """Supported currencies (ISO 4217)."""

    INR = "INR"  # Indian Rupee
    USD = "USD"  # US Dollar
    EUR = "EUR"  # Euro


# Custom type for Decimal with 2 decimal places
Decimal2 = Annotated[
    Decimal,
    BeforeValidator(lambda v: Decimal(str(v)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
    PlainSerializer(lambda v: str(v), return_type=str, when_used="json"),
    WithJsonSchema({"type": "string", "pattern": r"^\d+(\.\d{1,2})?$"}),
    Field(description="Decimal value with 2 decimal places"),
]


@dataclass(frozen=True, slots=True)
class Money:
    """
    Represents a monetary amount in a specific currency.

    Immutable value object with built-in arithmetic operations
    and currency validation.
    """

    amount: Decimal2
    currency: Currency = Currency.INR

    def __post_init__(self):
        # Ensure amount is properly quantized
        object.__setattr__(
            self,
            "amount",
            self.amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
        )

    def __add__(self, other: Money) -> Money:
        if not isinstance(other, Money):
            return NotImplemented
        if self.currency != other.currency:
            raise ValueError(f"Cannot add {self.currency} and {other.currency}")
        return Money(self.amount + other.amount, self.currency)

    def __sub__(self, other: Money) -> Money:
        if not isinstance(other, Money):
            return NotImplemented
        if self.currency != other.currency:
            raise ValueError(f"Cannot subtract {self.currency} and {other.currency}")
        return Money(self.amount - other.amount, self.currency)

    def __mul__(self, multiplier: Decimal | int | float) -> Money:
        if isinstance(multiplier, (int, float)):
            multiplier = Decimal(str(multiplier))
        return Money(self.amount * multiplier, self.currency)

    def __truediv__(self, divisor: Decimal | int | float) -> Money:
        if isinstance(divisor, (int, float)):
            divisor = Decimal(str(divisor))
        return Money(self.amount / divisor, self.currency)

    def __neg__(self) -> Money:
        return Money(-self.amount, self.currency)

    def __lt__(self, other: Money) -> bool:
        if not isinstance(other, Money):
            return NotImplemented
        if self.currency != other.currency:
            raise ValueError(f"Cannot compare {self.currency} and {other.currency}")
        return self.amount < other.amount

    def __le__(self, other: Money) -> bool:
        return self == other or self < other

    def __gt__(self, other: Money) -> bool:
        return not self <= other

    def __ge__(self, other: Money) -> bool:
        return not self < other

    def is_zero(self) -> bool:
        return self.amount == 0

    def is_positive(self) -> bool:
        return self.amount > 0

    def is_negative(self) -> bool:
        return self.amount < 0

    def abs(self) -> Money:
        return Money(abs(self.amount), self.currency)

    def round(self, places: int = 2) -> Money:
        quantizer = Decimal("0.1") ** places
        return Money(self.amount.quantize(quantizer, rounding=ROUND_HALF_UP), self.currency)

    def to_paise(self) -> int:
        """Convert to smallest currency unit (paise for INR)."""
        return int(self.amount * 100)

    @classmethod
    def from_paise(cls, paise: int, currency: Currency = Currency.INR) -> Money:
        """Create Money from paise."""
        return cls(Decimal(paise) / 100, currency)

    def __str__(self) -> str:
        symbol = {"INR": "₹", "USD": "$", "EUR": "€"}.get(self.currency.value, self.currency.value)
        return f"{symbol}{self.amount:,.2f}"

    def __repr__(self) -> str:
        return f"Money({self.amount}, {self.currency.value})"


# =============================================================================
# Percentage
# =============================================================================

@dataclass(frozen=True, slots=True)
class Percentage:
    """Represents a percentage value (0-100 or more for markups)."""

    value: Decimal2

    def __post_init__(self):
        object.__setattr__(
            self,
            "value",
            self.value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
        )

    def apply_to(self, amount: Money) -> Money:
        """Apply percentage to a monetary amount."""
        if amount.currency != Currency.INR:
            raise ValueError("Percentage can only be applied to INR amounts")
        return Money(amount.amount * self.value / 100, amount.currency)

    def __mul__(self, other: Money) -> Money:
        return self.apply_to(other)

    def __str__(self) -> str:
        return f"{self.value}%"

    def __repr__(self) -> str:
        return f"Percentage({self.value})"


# =============================================================================
# Quantity & Rate
# =============================================================================

@dataclass(frozen=True, slots=True)
class Quantity:
    """Represents a quantity with unit of measure."""

    value: Decimal2
    unit: str = "NOS"  # Default: Numbers

    def __post_init__(self):
        object.__setattr__(
            self,
            "value",
            self.value.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP),
        )

    def __mul__(self, rate: Rate) -> Money:
        """Multiply quantity by rate to get amount."""
        return Money(self.value * rate.value, rate.currency)

    def __str__(self) -> str:
        return f"{self.value} {self.unit}"

    def __repr__(self) -> str:
        return f"Quantity({self.value}, {self.unit})"


@dataclass(frozen=True, slots=True)
class Rate:
    """Represents a rate (price per unit)."""

    value: Decimal2
    currency: Currency = Currency.INR
    per_unit: str = "NOS"

    def __post_init__(self):
        object.__setattr__(
            self,
            "value",
            self.value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
        )

    def __mul__(self, quantity: Quantity) -> Money:
        """Multiply rate by quantity to get amount."""
        return Money(self.value * quantity.value, self.currency)

    def __str__(self) -> str:
        return f"{self.value}/{self.per_unit}"

    def __repr__(self) -> str:
        return f"Rate({self.value}, {self.currency.value}, {self.per_unit})"


# =============================================================================
# Address
# =============================================================================

@dataclass(frozen=True, slots=True)
class Address:
    """Physical address."""

    line1: str
    line2: str | None = None
    city: str = ""
    state: str = ""
    postal_code: str = ""
    country: str = "India"

    def __post_init__(self):
        # Normalize whitespace
        for field_name in ["line1", "line2", "city", "state", "postal_code", "country"]:
            value = getattr(self, field_name)
            if value:
                object.__setattr__(self, field_name, " ".join(value.split()))

    def full_address(self) -> str:
        """Get formatted full address."""
        parts = [self.line1]
        if self.line2:
            parts.append(self.line2)
        parts.extend([self.city, self.state, self.postal_code, self.country])
        return ", ".join(filter(None, parts))

    def __str__(self) -> str:
        return self.full_address()


# =============================================================================
# Contact Info
# =============================================================================

@dataclass(frozen=True, slots=True)
class ContactInfo:
    """Contact information for a person or organization."""

    name: str
    email: str | None = None
    phone: str | None = None
    mobile: str | None = None
    designation: str | None = None
    department: str | None = None

    def __post_init__(self):
        # Normalize
        object.__setattr__(self, "name", " ".join(self.name.split()))
        if self.email:
            object.__setattr__(self, "email", self.email.lower().strip())
        if self.phone:
            object.__setattr__(self, "phone", "".join(filter(str.isdigit, self.phone)))
        if self.mobile:
            object.__setattr__(self, "mobile", "".join(filter(str.isdigit, self.mobile)))


# =============================================================================
# Indian Tax Identifiers
# =============================================================================

# GSTIN pattern: 2 digits state code + 10 chars PAN + 1 char entity + 1 char blank + 1 check digit
GSTIN_PATTERN = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$")
PAN_PATTERN = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]{1}$")
IFSC_PATTERN = re.compile(r"^[A-Z]{4}0[A-Z0-9]{6}$")


def _validate_gstin(v: str) -> str:
    if not GSTIN_PATTERN.match(v):
        raise ValueError("Invalid GSTIN format")
    return v.upper()


def _validate_pan(v: str) -> str:
    if not PAN_PATTERN.match(v):
        raise ValueError("Invalid PAN format")
    return v.upper()


def _validate_ifsc(v: str) -> str:
    if not IFSC_PATTERN.match(v):
        raise ValueError("Invalid IFSC format")
    return v.upper()


GSTIN = Annotated[
    str,
    BeforeValidator(_validate_gstin),
    PlainSerializer(lambda v: v, return_type=str, when_used="json"),
    WithJsonSchema({"type": "string", "pattern": GSTIN_PATTERN.pattern}),
    Field(description="Goods and Services Tax Identification Number"),
]

PAN = Annotated[
    str,
    BeforeValidator(_validate_pan),
    PlainSerializer(lambda v: v, return_type=str, when_used="json"),
    WithJsonSchema({"type": "string", "pattern": PAN_PATTERN.pattern}),
    Field(description="Permanent Account Number"),
]

IFSC = Annotated[
    str,
    BeforeValidator(_validate_ifsc),
    PlainSerializer(lambda v: v, return_type=str, when_used="json"),
    WithJsonSchema({"type": "string", "pattern": IFSC_PATTERN.pattern}),
    Field(description="Indian Financial System Code"),
]


# =============================================================================
# Helper Functions
# =============================================================================

def calculate_gst(amount: Money, rate: Percentage) -> Money:
    """Calculate GST amount."""
    return rate.apply_to(amount)


def split_gst(amount: Money, is_interstate: bool) -> tuple[Money, Money]:
    """Split GST into CGST/SGST (intra-state) or IGST (inter-state)."""
    if is_interstate:
        return amount, Money(0, amount.currency)  # IGST, no CGST/SGST
    half = amount / 2
    return half, half  # CGST, SGST


def calculate_tds(amount: Money, rate: Percentage) -> Money:
    """Calculate TDS amount."""
    return rate.apply_to(amount)