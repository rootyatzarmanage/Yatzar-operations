from datetime import datetime, timezone
from typing import Sequence
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from yo.models.support import (
    DropdownOption,
)
from yo.models.employee import Employee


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
                DropdownOption.value == value,
                DropdownOption.deleted_at.is_(None),
            )
        )

        return result.scalar_one_or_none()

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



