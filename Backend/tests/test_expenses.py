import asyncio
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
import unittest
from uuid import uuid4
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError

from yo.models.employee import Employee
from yo.schemas.requests.expenses import (
    ExpenseBatchCreate,
    ExpenseCreate,
    ExpensePaymentRequest,
    ExpenseReviewRequest,
)
from yo.services.expenses import (
    ExpenseService,
    can_view_expense,
    expense_employee,
    require_expense_admin,
)


def valid_expense(**overrides):
    values = {
        "expense_date": date.today(),
        "category": "Travel",
        "amount": "125.50",
        "remarks": "Client visit",
    }
    return {**values, **overrides}


class ExpenseRequestTests(unittest.TestCase):
    def test_expense_validation_requires_valid_amount_date_and_other_category(self):
        with self.assertRaises(ValidationError):
            ExpenseCreate(**valid_expense(amount="0"))
        with self.assertRaises(ValidationError):
            ExpenseCreate(**valid_expense(expense_date=date.today() + timedelta(days=1)))
        with self.assertRaises(ValidationError):
            ExpenseCreate(**valid_expense(category="Other"))

        expense = ExpenseCreate(**valid_expense(category="Other", other_category="Parking"))
        self.assertEqual(expense.other_category, "Parking")

    def test_batch_expense_request_is_limited_to_twenty_items(self):
        with self.assertRaises(ValidationError):
            ExpenseBatchCreate(expenses=[valid_expense()] * 21)

    def test_rejection_requires_a_reason_and_payment_date_cannot_be_future(self):
        with self.assertRaises(ValidationError):
            ExpenseReviewRequest(status="rejected")
        with self.assertRaises(ValidationError):
            ExpensePaymentRequest(payment_date=date.today() + timedelta(days=1))

    def test_employee_cannot_read_another_employees_expense(self):
        user = SimpleNamespace(role=SimpleNamespace(name="Employee"))
        employee = SimpleNamespace(id=uuid4())
        expense = SimpleNamespace(employee_id=uuid4())
        with self.assertRaises(HTTPException) as error:
            can_view_expense(user, employee, expense)
        self.assertEqual(error.exception.status_code, 404)

    def test_super_admin_cannot_submit_expense_as_employee(self):
        user = SimpleNamespace(role=SimpleNamespace(name="Super Admin"))
        with self.assertRaises(HTTPException) as error:
            expense_employee(user, SimpleNamespace(id=uuid4()))
        self.assertEqual(error.exception.status_code, 403)

    def test_employee_cannot_use_admin_review_actions(self):
        user = SimpleNamespace(role=SimpleNamespace(name="Employee"))
        with self.assertRaises(HTTPException) as error:
            require_expense_admin(user)
        self.assertEqual(error.exception.status_code, 403)


class FakeResult:
    def __init__(self, value):
        self.value = value

    def unique(self):
        return self

    def scalar_one_or_none(self):
        return self.value


class FakeSession:
    def __init__(self, expense):
        self.expense = expense
        self.statements = []

    async def execute(self, query):
        self.statements.append(query)
        return FakeResult(self.expense)

    async def flush(self):
        return None


class FakeCreateSession:
    def __init__(self):
        self.expenses = []

    def add_all(self, expenses):
        self.expenses = expenses

    async def flush(self):
        now = datetime.now(timezone.utc)
        for expense in self.expenses:
            expense.id = uuid4()
            expense.created_at = now
            expense.updated_at = now


class ExpenseWorkflowTests(unittest.TestCase):
    def test_create_expenses_serializes_without_lazy_loading_attachments(self):
        employee = Employee(
            id=uuid4(),
            employee_code="EMP-0001",
            display_name="Example Employee",
        )
        service = ExpenseService(FakeCreateSession())
        serialize = ExpenseService.serialize

        def serialize_with_loaded_attachments(expense):
            self.assertIn("attachments", expense.__dict__)
            return serialize(expense)

        async def workflow():
            with patch.object(
                ExpenseService,
                "serialize",
                staticmethod(serialize_with_loaded_attachments),
            ):
                return await service.create_expenses(
                    ExpenseBatchCreate(expenses=[valid_expense()]),
                    employee,
                    uuid4(),
                )

        result = asyncio.run(workflow())
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0].attachments, [])
        self.assertEqual(result[0].employee_name, "Example Employee")

    def test_expense_must_be_approved_before_it_can_be_marked_paid(self):
        employee_id = uuid4()
        actor_id = uuid4()
        expense = SimpleNamespace(
            id=uuid4(),
            request_code="EXP-12345678",
            employee_id=employee_id,
            employee=SimpleNamespace(
                employee_code="EMP-0001",
                display_name="Example Employee",
                employee_name=None,
            ),
            expense_date=date.today(),
            category="Travel",
            other_category=None,
            amount=Decimal("125.50"),
            remarks="Client visit",
            status="pending",
            review_note=None,
            reviewed_at=None,
            payment_date=None,
            payment_reference=None,
            created_at=datetime.now(timezone.utc),
            attachments=[],
            reviewed_by=None,
            paid_by=None,
            updated_by=None,
        )
        session = FakeSession(expense)
        service = ExpenseService(session)

        async def workflow():
            with self.assertRaises(HTTPException) as error:
                await service.record_payment(
                    expense.id,
                    ExpensePaymentRequest(payment_date=date.today()),
                    actor_id,
                )
            self.assertEqual(error.exception.status_code, 409)

            reviewed = await service.review(
                expense.id,
                ExpenseReviewRequest(status="approved"),
                actor_id,
            )
            self.assertEqual(reviewed.status, "approved")

            with self.assertRaises(HTTPException) as early_payment_error:
                await service.record_payment(
                    expense.id,
                    ExpensePaymentRequest(payment_date=date.today() - timedelta(days=1)),
                    actor_id,
                )
            self.assertEqual(early_payment_error.exception.status_code, 422)

            paid = await service.record_payment(
                expense.id,
                ExpensePaymentRequest(payment_date=date.today()),
                actor_id,
            )
            self.assertEqual(paid.status, "paid")
            self.assertEqual(expense.paid_by, actor_id)

        asyncio.run(workflow())
        self.assertEqual(len(session.statements), 4)
