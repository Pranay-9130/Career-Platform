from app.models.base import Base, BaseUUIDModel, TimestampMixin
from app.models.user import User, UserRole
from app.models.profile import Profile
from app.models.project import Project
from app.models.project_bookmark import ProjectBookmark
from app.models.project_star import ProjectStar
from app.models.project_comment import ProjectComment
from app.models.project_screenshot import ProjectScreenshot
from app.models.project_report import ProjectReport
from app.models.usage_event import UsageEvent
from app.models.platform_settings import PlatformSettings
from app.models.password_reset import PasswordResetToken, PasswordResetOTP
from app.models.job import Job
from app.models.job_application import JobApplication
from app.models.job_bookmark import JobBookmark
from app.models.job_announcement import JobAnnouncement
from app.models.notification import Notification
from app.models.resume import Resume
from app.models.auth_session import AuthSession
from app.models.stored_archive import StoredArchive
from app.models.stored_image import StoredImage
from app.models.skill_intelligence import (
    StudentTargetRole,
    StudentSkill,
    SkillStatus,
    SkillSource,
)
from app.models.placement_preparation import (
    PreparationRole,
    PreparationTopic,
    PreparationMaterial,
)
from app.models.career_discovery import StudentCareerDiscovery
from app.models.announcement import FeatureAnnouncement, UserAnnouncementTracking
from app.models.account_deletion import AccountDeletionRequest
from app.models.ats_analysis import AtsAnalysis
from app.models.admin_tools import AdminAuditLog, AdminEmailCampaign, EmailOptOut
from app.models.marketplace import MarketplaceListing, MarketplaceOrder, MarketplaceSettings
from app.models.institution import (
    CollegeRequest,
    FacultyMembership,
    Institution,
    InstitutionDomain,
    MembershipEvent,
    MembershipRequest,
    RecoveryEmail,
    StudentMembership,
)
from app.models.placement_profile import AcademicChangeRequest, PlacementProfile
from app.models.campus_drive import CampusNotice, CampusDrive, EligibilityCriteria, EligibilityResult, PlacementApplication
from app.models.mock_test import MockTest, MockTestParticipant, MockTestAudit
from app.models.job_discovery import DiscoveredJob, DiscoveryFetch

__all__ = [
    "Base",
    "BaseUUIDModel",
    "TimestampMixin",
    "User",
    "UserRole",
    "Profile",
    "Project",
    "ProjectBookmark",
    "ProjectStar",
    "ProjectComment",
    "ProjectScreenshot",
    "ProjectReport",
    "UsageEvent",
    "PlatformSettings",
    "PasswordResetToken",
    "PasswordResetOTP",
    "CampusDrive",
    "CampusNotice",
    "EligibilityCriteria",
    "EligibilityResult",
    "PlacementApplication",
    "Job",
    "JobApplication",
    "JobBookmark",
    "JobAnnouncement",
    "Notification",
    "Resume",
    "AuthSession",
    "StoredArchive",
    "StoredImage",
    "StudentTargetRole",
    "StudentSkill",
    "SkillStatus",
    "SkillSource",
    "PreparationRole",
    "PreparationTopic",
    "PreparationMaterial",
    "StudentCareerDiscovery",
    "FeatureAnnouncement",
    "UserAnnouncementTracking",
    "AccountDeletionRequest",
    "MarketplaceSettings",
    "MarketplaceListing",
    "MarketplaceOrder",
    "Institution",
    "InstitutionDomain",
    "StudentMembership",
    "CollegeRequest",
    "FacultyMembership",
    "MembershipRequest",
    "MembershipEvent",
    "RecoveryEmail",
    "PlacementProfile",
    "AcademicChangeRequest",
    "DiscoveredJob",
    "DiscoveryFetch",
]




from app.models.preparation_practice import PreparationQuestion, PreparationAttempt, PreparationInterview, PreparationCompanyTrack, PreparationQuestionReport, DrivePreparationPlan, CodingPracticeResult
