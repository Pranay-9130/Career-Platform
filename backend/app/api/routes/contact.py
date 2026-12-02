import logging
from fastapi import APIRouter, Depends, status
from app.core.config import settings
from app.schemas.contact import ContactCreate, ContactResponse
from app.core.rate_limiter import contact_rate_limiter
from app.services.email_service import EmailService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/contact", tags=["Contact"])

@router.post("", response_model=ContactResponse, status_code=status.HTTP_201_CREATED, dependencies=[Depends(contact_rate_limiter)])
async def submit_contact_inquiry(payload: ContactCreate):
    """
    Submit a contact inquiry from the public website.
    Forwards the message to CONTACT_EMAIL when it is configured.
    """
    inbox = (settings.CONTACT_EMAIL or "").strip()
    if inbox:
        delivered = await EmailService.send_contact_inquiry_email(
            to_email=inbox,
            name=payload.name,
            reply_to=str(payload.email),
            subject=payload.subject,
            message=payload.message,
        )
        if not delivered:
            logger.error("Contact inquiry could not be forwarded to CONTACT_EMAIL.")
    else:
        logger.warning("Contact inquiry received but CONTACT_EMAIL is not set; message was not forwarded.")

    return ContactResponse(
        success=True,
        message=f"Thank you, {payload.name}. Your inquiry regarding '{payload.subject}' has been received."
    )
