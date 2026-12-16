from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from yo.models.employee_experience import EmployeeExperience


class EmployeeExperienceRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def list_for_employee(self, employee_id: UUID) -> list[EmployeeExperience]:
        result = await self.session.scalars(
            select(EmployeeExperience)
            .where(
                EmployeeExperience.employee_id == employee_id,
                EmployeeExperience.deleted_at.is_(None),
            )
            .order_by(
                EmployeeExperience.start_year.desc(),
                EmployeeExperience.start_month.desc(),
                EmployeeExperience.created_at.desc(),
            )
        )
        return list(result.all())

    async def get_for_employee(
        self, employee_id: UUID, experience_id: UUID,
    ) -> EmployeeExperience | None:
        return await self.session.scalar(
            select(EmployeeExperience).where(
                EmployeeExperience.id == experience_id,
                EmployeeExperience.employee_id == employee_id,
                EmployeeExperience.deleted_at.is_(None),
            )
        )

    async def create(self, employee_id: UUID, values: dict) -> EmployeeExperience:
        experience = EmployeeExperience(employee_id=employee_id, **values)
        self.session.add(experience)
        await self.session.flush()
        return experience

    async def update(
        self, experience: EmployeeExperience, values: dict,
    ) -> EmployeeExperience:
        for key, value in values.items():
            setattr(experience, key, value)
        await self.session.flush()
        return experience

    async def soft_delete(
        self, experience: EmployeeExperience, user_id: UUID,
    ) -> None:
        experience.deleted_at = datetime.now(timezone.utc)
        experience.deleted_by = user_id
        experience.updated_by = user_id
        await self.session.flush()
