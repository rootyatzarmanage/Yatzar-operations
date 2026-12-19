from datetime import datetime, timezone
from typing import Sequence
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from yo.models.support import (
    DropdownOption,
)
from yo.models.employee import Employee
from yo.models.employee_experience import EmployeeExperience


def _split_skill_tokens(skills_text: str | None) -> list[str]:
    if not skills_text:
        return []
    tokens: list[str] = []
    seen: set[str] = set()
    for part in skills_text.split(","):
        cleaned = part.strip()
        if not cleaned or len(cleaned) > 150:
            continue
        key = cleaned.casefold()
        if key not in seen:
            seen.add(key)
            tokens.append(cleaned)
    return tokens


class SupportRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

   
    async def list_options(
        self,
        kind: str,
    ) -> Sequence[DropdownOption]:
        result = await self.session.execute(
            select(DropdownOption)
            .where(
                DropdownOption.kind == kind,
                DropdownOption.deleted_at.is_(None),
            )
            .order_by(DropdownOption.value.asc())
        )

        return result.scalars().all()

    async def get_option_by_id(
        self,
        option_id: UUID,
    ) -> DropdownOption | None:
        result = await self.session.execute(
            select(DropdownOption).where(
                DropdownOption.id == option_id,
                DropdownOption.deleted_at.is_(None),
            )
        )

        return result.scalar_one_or_none()

    async def list_option_usage(self, option: DropdownOption) -> list[Employee]:
        if option.kind == "salary_template":
            from yo.models.payroll import PayrollProfile

            result = await self.session.execute(
                select(Employee)
                .join(PayrollProfile, PayrollProfile.employee_id == Employee.id)
                .where(
                    PayrollProfile.salary_template == option.value,
                    PayrollProfile.deleted_at.is_(None),
                    Employee.deleted_at.is_(None),
                )
                .order_by(Employee.employee_name.asc(), Employee.employee_code.asc())
            )
            return list(result.scalars().all())
        if option.kind == "skill":
            result = await self.session.execute(
                select(Employee)
                .where(Employee.skills.is_not(None), Employee.deleted_at.is_(None))
                .order_by(Employee.employee_name.asc(), Employee.employee_code.asc())
            )
            target = option.value.strip().casefold()
            return [
                employee
                for employee in result.scalars().all()
                if any(token.casefold() == target for token in _split_skill_tokens(employee.skills))
            ]
        field = Employee.department if option.kind == "department" else Employee.reporting_manager
        result = await self.session.execute(
            select(Employee)
            .where(field == option.value, Employee.deleted_at.is_(None))
            .order_by(Employee.employee_name.asc(), Employee.employee_code.asc())
        )
        return list(result.scalars().all())

    async def get_option_by_kind_and_value(
        self,
        kind: str,
        value: str,
    ) -> DropdownOption | None:
        result = await self.session.execute(
            select(DropdownOption).where(
                DropdownOption.kind == kind,
                func.lower(DropdownOption.value) == value.strip().lower(),
                DropdownOption.deleted_at.is_(None),
            )
        )

        return result.scalar_one_or_none()

    async def sync_skill_options(self, skills_text: str | None) -> None:
        tokens = _split_skill_tokens(skills_text)
        if not tokens:
            return
        existing_rows = await self.session.execute(
            select(DropdownOption.value).where(
                DropdownOption.kind == "skill",
                DropdownOption.deleted_at.is_(None),
            )
        )
        existing_keys = {val.strip().casefold() for val in existing_rows.scalars().all()}
        added = False
        for token in tokens:
            if token.casefold() not in existing_keys:
                self.session.add(DropdownOption(kind="skill", value=token))
                existing_keys.add(token.casefold())
                added = True
        if added:
            await self.session.flush()

    async def sync_existing_skills(self) -> None:
        emp_rows = await self.session.execute(
            select(Employee.skills).where(
                Employee.deleted_at.is_(None),
                Employee.skills.is_not(None),
            )
        )
        exp_rows = await self.session.execute(
            select(EmployeeExperience.skills).where(
                EmployeeExperience.deleted_at.is_(None),
                EmployeeExperience.skills.is_not(None),
            )
        )
        existing_rows = await self.session.execute(
            select(DropdownOption.value).where(DropdownOption.kind == "skill")
        )
        existing_keys = {val.strip().casefold() for val in existing_rows.scalars().all()}
        added = False
        for raw_skills in [*emp_rows.scalars().all(), *exp_rows.scalars().all()]:
            for token in _split_skill_tokens(raw_skills):
                if token.casefold() not in existing_keys:
                    self.session.add(DropdownOption(kind="skill", value=token))
                    existing_keys.add(token.casefold())
                    added = True
        if added:
            await self.session.flush()

    async def create_option(
        self,
        option: DropdownOption,
    ) -> DropdownOption:
        self.session.add(option)
        await self.session.flush()
        await self.session.refresh(option)

        return option

    async def update_option(
        self,
        option: DropdownOption,
    ) -> DropdownOption:
        await self.session.flush()
        await self.session.refresh(option)

        return option

    async def soft_delete_option(
        self,
        option: DropdownOption,
    ) -> None:
        option.deleted_at = datetime.now(timezone.utc)

        await self.session.flush()



