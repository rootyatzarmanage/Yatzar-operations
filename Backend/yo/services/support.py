from typing import Sequence
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from yo.core.exceptions import ConflictException, NotFoundException
from yo.models.support import DropdownOption
from yo.repositories.support import SupportRepository
from yo.schemas.requests.support import  DropdownOptionRequest


class SupportService:
    def __init__(self, session: AsyncSession):
        self.session = session
        self.repository = SupportRepository(session)

   
    async def list_options(
        self,
        kind: str,
    ) -> Sequence[DropdownOption]:
        if kind == "skill":
            await self.repository.sync_existing_skills()
        return await self.repository.list_options(
            kind
        )

    async def create_option(
        self,
        kind: str,
        request: DropdownOptionRequest,
    ) -> DropdownOption:
        value = request.value.strip()

        existing = await self.repository.get_option_by_kind_and_value(
            kind=kind,
            value=value,
        )

        if existing:
            raise ConflictException(
                "That option already exists."
            )

        option = DropdownOption(
            kind=kind,
            value=value,
            description=request.description,
        )

        return await self.repository.create_option(
            option
        )

    async def get_option(
        self,
        option_id: UUID,
    ) -> DropdownOption:
        option = await self.repository.get_option_by_id(
            option_id
        )

        if not option:
            raise NotFoundException(
                "Dropdown option",
                str(option_id),
            )

        return option

    async def update_option(
        self,
        option_id: UUID,
        request: DropdownOptionRequest,
    ) -> DropdownOption:
        option = await self.get_option(
            option_id
        )

        value = request.value.strip()

        existing = await self.repository.get_option_by_kind_and_value(
            kind=option.kind,
            value=value,
        )

        if existing and existing.id != option.id:
            raise ConflictException(
                "That option already exists."
            )

        option.value = value
        if request.description is not None:
            option.description = request.description

        return await self.repository.update_option(
            option
        )

    async def delete_option(
        self,
        option_id: UUID,
    ) -> None:
        option = await self.get_option(
            option_id
        )

        await self.repository.soft_delete_option(
            option
        )

    async def get_option_usage(self, option_id: UUID) -> dict:
        option = await self.get_option(option_id)
        employees = await self.repository.list_option_usage(option)
        return {
            "option_id": str(option.id),
            "value": option.value,
            "kind": option.kind,
            "employees": [
                {
                    "id": str(employee.id),
                    "employee_code": employee.employee_code,
                    "name": employee.display_name or employee.employee_name or employee.employee_code,
                }
                for employee in employees
            ],
        }
