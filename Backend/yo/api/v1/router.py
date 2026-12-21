from fastapi import APIRouter

from yo.api.v1.endpoints.employee import router as employee_router
from yo.api.v1.endpoints.role import router as role_router
from yo.api.v1.endpoints.support import router as support_router
from yo.api.v1.endpoints.auth import router as auth_router
from yo.api.v1.endpoints.workspace import router as workspace_router
from yo.api.v1.endpoints.contact import router as contact_router
from yo.api.v1.endpoints.tag import router as tag_router
from yo.api.v1.endpoints.task import router as task_router
from yo.api.v1.endpoints.meeting import router as meeting_router
from yo.api.v1.endpoints.call import router as call_router
from yo.api.v1.endpoints.campaign import router as campaigns_router
from yo.api.v1.endpoints.event_webinar import router as event_webinar_router
from yo.api.v1.endpoints.email_marketing import router as email_marketing_router
from yo.api.v1.endpoints.mail import router as mail_router
from yo.api.v1.endpoints.calendar_event import router as calendar_event_router
from yo.api.v1.endpoints.profile import router as profile_router
from yo.api.v1.endpoints.control_panel import router as control_panel_router
from yo.api.v1.endpoints.notifications import router as notifications_router
from yo.api.v1.endpoints.calendar_overview import router as calendar_overview_router
from yo.api.v1.endpoints.meeting_provider import router as meeting_provider_router
from yo.api.v1.endpoints.utility import router as utility_router
from yo.api.v1.endpoints.attendance import router as attendance_router
from yo.api.v1.endpoints.payroll import router as payroll_router
from yo.api.v1.endpoints.expenses import router as expenses_router

from yo.api.v1.endpoints.inventory import router as inventory_router

api_v1_router = APIRouter()
api_v1_router.include_router(inventory_router)
api_v1_router.include_router(employee_router)
api_v1_router.include_router(role_router)
api_v1_router.include_router(support_router)
api_v1_router.include_router(auth_router)
api_v1_router.include_router(profile_router)
api_v1_router.include_router(control_panel_router)
api_v1_router.include_router(notifications_router)
api_v1_router.include_router(calendar_overview_router)
api_v1_router.include_router(meeting_provider_router)
api_v1_router.include_router(utility_router)
api_v1_router.include_router(attendance_router)
api_v1_router.include_router(payroll_router)
api_v1_router.include_router(expenses_router)
api_v1_router.include_router(workspace_router)
api_v1_router.include_router(contact_router)
api_v1_router.include_router(tag_router)
api_v1_router.include_router(task_router)
api_v1_router.include_router(meeting_router)
api_v1_router.include_router(call_router)
api_v1_router.include_router(campaigns_router)
api_v1_router.include_router(event_webinar_router)
api_v1_router.include_router(email_marketing_router)
api_v1_router.include_router(mail_router)
api_v1_router.include_router(calendar_event_router)
