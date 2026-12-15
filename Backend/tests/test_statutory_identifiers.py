import unittest

from pydantic import ValidationError

from yo.schemas.requests.employee import (
    EmployeeCreateRequest,
    EmployeeDraftRequest,
    EmployeeUpdateRequest,
)
from yo.schemas.requests.profile import EmployeeProfileUpdateRequest


IDENTIFIER_SCHEMAS = (
    EmployeeCreateRequest,
    EmployeeDraftRequest,
    EmployeeUpdateRequest,
    EmployeeProfileUpdateRequest,
)


class StatutoryIdentifierTests(unittest.TestCase):
    def test_valid_identifiers_are_normalized(self):
        payload = EmployeeProfileUpdateRequest(
            aadhar_number="123456789012",
            pan_number="abcde1234f",
            uan_number="987654321012",
            ifsc_code="abcd0123456",
        )

        self.assertEqual(payload.aadhar_number, "123456789012")
        self.assertEqual(payload.pan_number, "ABCDE1234F")
        self.assertEqual(payload.uan_number, "987654321012")
        self.assertEqual(payload.ifsc_code, "ABCD0123456")

    def test_empty_optional_identifiers_are_allowed(self):
        payload = EmployeeProfileUpdateRequest(
            aadhar_number=" ",
            pan_number="",
            uan_number="",
            ifsc_code=" ",
        )

        self.assertIsNone(payload.aadhar_number)
        self.assertIsNone(payload.pan_number)
        self.assertIsNone(payload.uan_number)
        self.assertIsNone(payload.ifsc_code)

    def test_invalid_identifiers_are_rejected_by_all_employee_request_schemas(self):
        invalid_values = (
            ("aadhar_number", "12345678901"),
            ("aadhar_number", "12345678901A"),
            ("pan_number", "ABCDE1234"),
            ("pan_number", "ABCDE1234!"),
            ("uan_number", "12345678901A"),
            ("ifsc_code", "ABCD012345"),
            ("ifsc_code", "ABCD01234-6"),
        )

        for schema in IDENTIFIER_SCHEMAS:
            for field_name, value in invalid_values:
                with self.subTest(
                    schema=schema.__name__,
                    field=field_name,
                    value=value,
                ):
                    with self.assertRaises(ValidationError) as raised:
                        schema.model_validate({field_name: value})
                    self.assertTrue(
                        any(
                            error["loc"] == (field_name,)
                            for error in raised.exception.errors()
                        )
                    )


if __name__ == "__main__":
    unittest.main()
