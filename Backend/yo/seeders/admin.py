import asyncio
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from yo.core.config import settings
from yo.core.security import hash_password
from yo.models.employee import Employee
from yo.models.permission import Menu, Role, RolePermission
from yo.models.user import User


MENU_SEEDS = [
    ("Teams", "teams", "/teams"),
    ("Attendance", "attendance", "/attendance"),
    ("App Permission", "appPermission", "/app-permission"),
    ("Workspace", "workspace", "/workspace"),
    ("Inventory", "inventory", "/inventory/products"),
    ("Templates", "templates", "/inventory/templates"),
    ("Products", "products", "/inventory/products"),
    ("Activity Logs", "activityLogs", "/activity-logs"),
    ("Analytics", "analytics", "/analytics"),
    ("Workspace Team", "workspaceTeam", "/team"),
    ("Contacts", "contacts", "/contacts"),
    ("Tags", "tags", "/tags"),
    ("Leads", "leads", "/leads"),
    ("Customers", "customers", "/customers"),
    ("Tasks", "tasks", "/tasks"),
    ("Meetings", "meetings", "/meetings"),
    ("Calls", "calls", "/calls"),
    ("Campaigns", "campaigns", "/campaigns"),
    ("Email Marketing", "emailMarketing", "/email-marketing"),
    ("Event Webinar", "eventWebinar", "/event-webinars"),
]

ROLE_SEEDS = {
    "Super Admin": {"all": True},
    "Admin": {"Attendance": (True, True, True, False), "Teams": (True, True, True, True), "Workspace": (True, True, True, False), "Contacts": (True, True, True, False), "Leads": (True, True, True, False), "Customers": (True, True, True, False)},
    "Manager": {"Teams": (True, True, True, False), "Workspace": (False, True, True, False), "Contacts": (True, True, True, False), "Leads": (True, True, True, False), "Customers": (True, True, True, False)},
    "Team Leader": {"Teams": (False, True, True, False), "Workspace": (False, True, False, False), "Contacts": (False, True, False, False), "Leads": (False, True, False, False), "Customers": (False, True, False, False)},
    "Accountant": {"Workspace": (True, True, True, False), "Contacts": (False, True, False, False), "Leads": (False, True, False, False), "Customers": (False, True, False, False)},
    "Employee": {"Attendance": (True, True, False, False), "Teams": (False, True, False, False), "Workspace": (False, True, False, False)},
    "Viewer": {"Teams": (False, True, False, False), "App Permission": (False, True, False, False), "Workspace": (False, True, False, False), "Contacts": (False, True, False, False), "Leads": (False, True, False, False), "Customers": (False, True, False, False)},
}

INDIA_LOCATIONS = {
    "Andhra Pradesh": ["Visakhapatnam", "Vijayawada", "Tirupati"],
    "Assam": ["Guwahati", "Dibrugarh", "Silchar"],
    "Bihar": ["Patna", "Gaya", "Muzaffarpur"],
    "Chhattisgarh": ["Raipur", "Bhilai", "Bilaspur"],
    "Delhi": ["New Delhi", "Central Delhi", "South Delhi"],
    "Goa": ["Panaji", "Margao", "Vasco da Gama"],
    "Gujarat": ["Ahmedabad", "Surat", "Vadodara", "Rajkot"],
    "Haryana": ["Gurugram", "Faridabad", "Panipat"],
    "Himachal Pradesh": ["Shimla", "Dharamshala", "Solan"],
    "Jharkhand": ["Ranchi", "Jamshedpur", "Dhanbad"],
    "Karnataka": ["Bengaluru Urban", "Mysuru", "Mangaluru", "Hubballi"],
    "Kerala": ["Thiruvananthapuram", "Kochi", "Kozhikode"],
    "Madhya Pradesh": ["Bhopal", "Indore", "Gwalior", "Jabalpur"],
    "Maharashtra": ["Mumbai", "Pune", "Nagpur", "Nashik", "Thane"],
    "Odisha": ["Bhubaneswar", "Cuttack", "Rourkela"],
    "Punjab": ["Amritsar", "Ludhiana", "Jalandhar"],
    "Rajasthan": ["Jaipur", "Jodhpur", "Udaipur", "Kota"],
    "Tamil Nadu": ["Chennai", "Coimbatore", "Madurai", "Salem"],
    "Telangana": ["Hyderabad", "Warangal", "Nizamabad"],
    "Uttar Pradesh": ["Lucknow", "Noida", "Kanpur", "Varanasi"],
    "Uttarakhand": ["Dehradun", "Haridwar", "Nainital"],
    "West Bengal": ["Kolkata", "Howrah", "Siliguri", "Durgapur"],
}


async def seed_default_data(session: AsyncSession) -> None:
    menus = {}
    for name, key, path in MENU_SEEDS:
        menu = await session.scalar(select(Menu).where(Menu.key == key))
        if not menu:
            menu = Menu(name=name, key=key, path=path)
            session.add(menu)
            await session.flush()
        menus[name] = menu

    roles = {}
    for name, permissions in ROLE_SEEDS.items():
        role = await session.scalar(select(Role).where(Role.name == name))
        if not role:
            role = Role(name=name, is_system=True)
            session.add(role)
            await session.flush()
        else:
            role.is_system = True
            role.deleted_at = None
        roles[name] = role
        for menu_name, menu in menus.items():
            values = (True, True, True, True) if permissions.get("all") else permissions.get(menu_name, (False, False, False, False))
            permission = await session.scalar(select(RolePermission).where(RolePermission.role_id == role.id, RolePermission.menu_id == menu.id))
            if not permission:
                session.add(RolePermission(role=role, menu=menu, can_create=values[0], can_view=values[1], can_update=values[2], can_delete=values[3]))

    admin = await session.scalar(select(User).where(User.username == settings.DEFAULT_SUPER_ADMIN_USERNAME))
    if not admin:
        session.add(User(username=settings.DEFAULT_SUPER_ADMIN_USERNAME, email=settings.DEFAULT_SUPER_ADMIN_EMAIL, password_hash=await run_in_threadpool(hash_password, settings.DEFAULT_SUPER_ADMIN_PASSWORD), role=roles["Super Admin"], is_active=True))
    else:
        admin.role = roles["Super Admin"]
        admin.is_active = True
        admin.deleted_at = None
        admin.email = settings.DEFAULT_SUPER_ADMIN_EMAIL
        admin.password_hash = await run_in_threadpool(hash_password, settings.DEFAULT_SUPER_ADMIN_PASSWORD)

    sample_employees = []
    for code, name, email, role_name, department, location, employee_type, status in sample_employees:
        exists = await session.scalar(select(Employee).where(Employee.employee_code == code))
        if exists:
            continue
        username = email.split("@", 1)[0]
        user = User(username=username, email=email, password_hash=await run_in_threadpool(hash_password, settings.DEFAULT_SUPER_ADMIN_PASSWORD), role=roles[role_name], is_active=True)
        session.add(Employee(user=user, status=1, employee_code=code, employee_name=name, employee_type=employee_type, date_of_birth=date(1995, 1, 1), gender="Other", mobile_number="+91-9000000000", email=email, address_line1="1 Main Street", country="India", state="Maharashtra", district="Mumbai", pincode="400001", date_of_joining=date(2026, 1, 1), department=department, designation="Team Member", work_location=location, employment_status=status))
    await session.commit()
    from yo.services.role import clear_permission_cache
    await clear_permission_cache()


async def main() -> None:
    from yo.core.database import AsyncSessionLocal, engine
    from yo.core.logging_config import configure_logging

    configure_logging()
    async with AsyncSessionLocal() as session:
        await seed_default_data(session)
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
