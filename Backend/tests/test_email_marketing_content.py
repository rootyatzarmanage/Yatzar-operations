import unittest
from uuid import UUID

from bs4 import BeautifulSoup

from yo.services.email_marketing import EmailMarketingService


def create_service() -> EmailMarketingService:
    service = EmailMarketingService.__new__(EmailMarketingService)
    service.tracking_base_url = "https://example.test/email-marketing"
    service.tracking_secret = "test-secret"
    return service


class EmailMarketingContentTests(unittest.TestCase):
    def test_fragment_uses_fluid_600px_container(self):
        service = create_service()
        result = service.prepare_email_content(
            "<p>Campaign content</p>",
            UUID("00000000-0000-0000-0000-000000000001"),
            UUID("00000000-0000-0000-0000-000000000002"),
        )
        soup = BeautifulSoup(result, "html.parser")
        container = soup.find("table", attrs={"width": "600"})

        self.assertIsNotNone(soup.find("meta", attrs={"name": "viewport"}))
        self.assertIsNotNone(container)
        self.assertIn("width:100%", container["style"])
        self.assertIn("max-width:600px", container["style"])
        self.assertEqual(container.find("p").get_text(), "Campaign content")
        self.assertIsNotNone(soup.find("img", attrs={"width": "1"}))

    def test_existing_document_head_is_preserved(self):
        service = create_service()
        result = service.prepare_email_content(
            "<html><head><title>Campaign</title></head>"
            "<body><p>Campaign content</p></body></html>",
            UUID("00000000-0000-0000-0000-000000000001"),
            UUID("00000000-0000-0000-0000-000000000002"),
        )
        soup = BeautifulSoup(result, "html.parser")

        self.assertEqual(soup.title.get_text(), "Campaign")
        self.assertIsNotNone(soup.body.find("table", attrs={"width": "600"}))
        self.assertEqual(soup.body.find("p").get_text(), "Campaign content")
