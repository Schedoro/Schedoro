 
 
from abc import ABC, abstractmethod
from datetime import date, datetime, time, timedelta
 
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from pymongo.asynchronous.database import AsyncDatabase
 
from appointments import AppointmentRepository
from auth import CurrentUser
from db import Database
from members import MANAGERS, MemberRepository, require_role
from models import Appointment, AppointmentStatus
 
DEFAULT_MAX_WEEKLY_HOURS = 40  # used when a team member has no maxWeeklyHours set yet
 
 
class UtilizationMetric(BaseModel):
    teamMemberId: str
    name: str
    scheduledHours: float
    maxWeeklyHours: float
    utilizationPercent: float
 
 
class DayCount(BaseModel):
    date: date
    appointments: int
 
 
class ScheduleSummary(BaseModel):
    
 
    totalHours: float  # hours worked by everyone, e.g. this month
    averageHoursPerWorker: float
    appointmentCount: int
    averageAppointmentHours: float
    busiestDay: date | None
    appointmentsPerDay: list[DayCount]
 
 
class TeamMemberRepository:
   
 
    def __init__(self, db: AsyncDatabase):
        self.members = MemberRepository(db)
 
    async def find_by_team(self, team_id: str) -> list[dict]:
        return [
            {"userId": m.memberId, "name": m.fullName or m.email, "maxWeeklyHours": m.maxWeeklyHours}
            for m in await self.members.list_for_team(team_id)
        ]
 
 
class UtilizationCalculator:
    
 
    def calculate(self, appointments: list[Appointment], team_members: list[dict], days: int) -> list[UtilizationMetric]:
        hours: dict[str, float] = {}
        for appt in appointments:
            if appt.status == AppointmentStatus.Cancelled:
                continue
            length = (appt.end - appt.start).total_seconds() / 3600
            for member_id in appt.assigneeIds:
                hours[member_id] = hours.get(member_id, 0) + length
 
        # everyone on the team, plus anyone booked who isn't in team_members yet
        members = {m["userId"]: m for m in team_members}
        for member_id in hours:
            members.setdefault(member_id, {"userId": member_id})
 
        metrics = []
        for member_id, member in members.items():
            max_weekly = member.get("maxWeeklyHours") or DEFAULT_MAX_WEEKLY_HOURS
            available = max_weekly * days / 7
            scheduled = hours.get(member_id, 0)
            metrics.append(UtilizationMetric(
                teamMemberId=member_id,
                name=member.get("name", member_id),
                scheduledHours=round(scheduled, 2),
                maxWeeklyHours=max_weekly,
                utilizationPercent=round(scheduled / available * 100, 1),
            ))
        return sorted(metrics, key=lambda m: m.utilizationPercent, reverse=True)
 
 
class ScheduleSummaryCalculator:
    
 
    def calculate(self, appointments: list[Appointment], team_members: list[dict], start: date, end: date) -> ScheduleSummary:
        active = [a for a in appointments if a.status != AppointmentStatus.Cancelled]
        per_day = {start + timedelta(days=i): 0 for i in range((end - start).days + 1)}
        total_hours = 0.0
        appointment_hours = 0.0
        workers = {m["userId"] for m in team_members}
        for appt in active:
            length = (appt.end - appt.start).total_seconds() / 3600
            appointment_hours += length
            total_hours += length * len(appt.assigneeIds)  # 2 workers on a 3h job = 6 hours worked
            workers.update(appt.assigneeIds)
            day = appt.start.date()
            if day in per_day:
                per_day[day] += 1
        count = len(active)
        busiest = max(per_day, key=per_day.get) if count else None
        return ScheduleSummary(
            totalHours=round(total_hours, 2),
            averageHoursPerWorker=round(total_hours / len(workers), 2) if workers else 0,
            appointmentCount=count,
            averageAppointmentHours=round(appointment_hours / count, 2) if count else 0,
            busiestDay=busiest,
            appointmentsPerDay=[DayCount(date=d, appointments=n) for d, n in per_day.items()],
        )
 
 
class IAnalyticsService(ABC):
    
 
    @abstractmethod
    async def get_worker_utilization(self, team_id: str, start: date, end: date) -> list[UtilizationMetric]: ...
 
    @abstractmethod
    async def get_schedule_summary(self, team_id: str, start: date, end: date) -> ScheduleSummary: ...
 
 
class AnalyticsService(IAnalyticsService):
    def __init__(
        self,
        appointments: AppointmentRepository,
        team_members: TeamMemberRepository,
        calculator: UtilizationCalculator,
        summary_calculator: ScheduleSummaryCalculator | None = None,
    ):
        self.appointments = appointments
        self.team_members = team_members
        self.calculator = calculator
        self.summary_calculator = summary_calculator or ScheduleSummaryCalculator()
 
    async def _load(self, team_id: str, start: date, end: date):
        if end < start:
            raise HTTPException(422, detail="end must be on or after start")
        range_start = datetime.combine(start, time.min)
        range_end = datetime.combine(end + timedelta(days=1), time.min)
        appointments = await self.appointments.find_by_date_range(team_id, range_start, range_end)
        team_members = await self.team_members.find_by_team(team_id)
        return appointments, team_members
 
    async def get_worker_utilization(self, team_id: str, start: date, end: date) -> list[UtilizationMetric]:
        
        appointments, team_members = await self._load(team_id, start, end)
        return self.calculator.calculate(appointments, team_members, (end - start).days + 1)
 
    async def get_schedule_summary(self, team_id: str, start: date, end: date) -> ScheduleSummary:
       
        appointments, team_members = await self._load(team_id, start, end)
        return self.summary_calculator.calculate(appointments, team_members, start, end)
 
 
router = APIRouter(prefix="/teams/{team_id}/analytics", tags=["analytics"])
 
 
def get_analytics_service(db: AsyncDatabase) -> IAnalyticsService:
    
    return AnalyticsService(
        AppointmentRepository(db), TeamMemberRepository(db), UtilizationCalculator(), ScheduleSummaryCalculator()
    )
 
 
@router.get("/utilization", response_model=list[UtilizationMetric])
async def get_utilization(
    team_id: str, user_id: CurrentUser, db: Database, start: date | None = None, end: date | None = None
):
    """Defaults to the current week (Monday to Sunday). Owners and managers only."""
    await require_role(db, team_id, user_id, *MANAGERS)
    if start is None:
        today = date.today()
        start = today - timedelta(days=today.weekday())
    if end is None:
        end = start + timedelta(days=6)
    return await get_analytics_service(db).get_worker_utilization(team_id, start, end)
 
 
@router.get("/summary", response_model=ScheduleSummary)
async def get_summary(
    team_id: str, user_id: CurrentUser, db: Database, start: date | None = None, end: date | None = None
):
    """Defaults to the current month. Owners and managers only."""
    await require_role(db, team_id, user_id, *MANAGERS)
    if start is None:
        start = date.today().replace(day=1)
    if end is None:
        next_month = (start.replace(day=28) + timedelta(days=4)).replace(day=1)
        end = next_month - timedelta(days=1)
    return await get_analytics_service(db).get_schedule_summary(team_id, start, end)
 