from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

PunchSlot = Literal["full", "morning", "afternoon"]


class PunchWindows(BaseModel):
    model_config = ConfigDict(extra="forbid")

    morning_checkin_from: int = Field(default=480, ge=0, lt=1440)
    morning_checkin_until: int = Field(default=600, ge=0, lt=1440)
    afternoon_checkin_from: int = Field(default=780, ge=0, lt=1440)
    afternoon_checkin_until: int = Field(default=840, ge=0, lt=1440)
    morning_checkout_until: int = Field(default=840, ge=0, lt=1440)
    afternoon_checkout_until: int = Field(default=1439, ge=0, lt=1440)
    full_checkout_until: int = Field(default=1439, ge=0, lt=1440)
    auto_checkout: int = Field(default=1439, ge=0, lt=1440)

    def checkin_window(self, slot: PunchSlot) -> tuple[int, int]:
        if slot == "afternoon":
            return self.afternoon_checkin_from, self.afternoon_checkin_until
        return self.morning_checkin_from, self.morning_checkin_until

    def checkout_window(
        self, slot: PunchSlot, checkin: int, shift_start: int, shift_end: int,
        morning_end: int, afternoon_start: int, half_minutes: int, full_minutes: int,
    ) -> tuple[int, int]:
        if slot == "morning":
            return morning_end, self.morning_checkout_until
        if slot == "afternoon":
            return max(afternoon_start, checkin) + half_minutes, self.afternoon_checkout_until
        return max(shift_end, max(shift_start, checkin) + full_minutes), self.full_checkout_until

    def validate_schedule(
        self, shift_start: int, shift_end: int, morning_end: int, afternoon_start: int,
        half_minutes: int, full_minutes: int,
    ) -> None:
        if not (
            self.morning_checkin_from <= shift_start <= self.morning_checkin_until
            < morning_end <= self.morning_checkout_until < self.auto_checkout
            and self.morning_checkin_until < self.afternoon_checkin_from <= afternoon_start
            <= self.afternoon_checkin_until < self.afternoon_checkout_until <= self.auto_checkout
            and shift_start < shift_end <= self.full_checkout_until <= self.auto_checkout
        ):
            raise ValueError("Check-in and check-out windows must follow the shift schedule within one day.")
        for slot in ("full", "afternoon"):
            _, last_checkin = self.checkin_window(slot)
            opens, closes = self.checkout_window(
                slot, last_checkin, shift_start, shift_end, morning_end,
                afternoon_start, half_minutes, full_minutes,
            )
            if opens > closes or opens >= self.auto_checkout:
                raise ValueError("The last allowed check-in must leave enough time to complete the required hours.")
