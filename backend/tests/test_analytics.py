import asyncio
import os
from datetime import datetime
 
os.environ.setdefault("MONGODB_URI", "mongodb://localhost:27017")  # db.py reads it on import, nothing connects
os.environ.setdefault("CLERK_SECRET_KEY", "test")
 
from analytics import TeamMemberRepository, UtilizationCalculator  # noqa: E402
from models import Appointment, AppointmentStatus, Member  # noqa: E402
 
 
def appt(aid, workers, start_h, end_h, day=23, status=AppointmentStatus.Scheduled):
    return Appointment(appointmentId=aid, teamId="t1", jobId="j", assigneeIds=workers,
                       start=datetime(2026, 11, day, start_h), end=datetime(2026, 11, day, end_h), status=status)
 
 
def test_utilization_uses_each_workers_max_weekly_hours():
    members = [{"userId": "m1", "name": "Sam", "maxWeeklyHours": 20}, {"userId": "m2", "name": "Alex", "maxWeeklyHours": None}]
    metrics = UtilizationCalculator().calculate([appt("1", ["m1"], 9, 17), appt("2", ["m2"], 9, 13)], members, 7)
    by_id = {m.teamMemberId: m for m in metrics}
    assert by_id["m1"].utilizationPercent == 40.0  # 8h of 20h
    assert by_id["m2"].maxWeeklyHours == 40 and by_id["m2"].utilizationPercent == 10.0  # default 40h
 
 
def test_unbooked_workers_are_listed_at_zero():
    members = [{"userId": "m1", "name": "Sam", "maxWeeklyHours": 20}, {"userId": "m3", "name": "Bo", "maxWeeklyHours": 30}]
    metrics = UtilizationCalculator().calculate([appt("1", ["m1"], 9, 11)], members, 7)
    bo = next(m for m in metrics if m.teamMemberId == "m3")
    assert bo.scheduledHours == 0 and bo.utilizationPercent == 0 and bo.name == "Bo"
 
 
def test_cancelled_hours_are_not_counted():
    members = [{"userId": "m1", "name": "Sam", "maxWeeklyHours": 20}]
    metrics = UtilizationCalculator().calculate(
        [appt("1", ["m1"], 9, 11), appt("2", ["m1"], 12, 16, status=AppointmentStatus.Cancelled)], members, 7)
    assert metrics[0].scheduledHours == 2
 
 
class FakeMemberRepository:
    async def list_for_team(self, team_id):
        return [Member(memberId="m1", teamId=team_id, email="sam@x.com", fullName="Sam", maxWeeklyHours=20),
                Member(memberId="m2", teamId=team_id, email="new@x.com")]
 
 
def test_team_members_are_read_from_members_and_keyed_by_member_id():
    repo = TeamMemberRepository.__new__(TeamMemberRepository)
    repo.members = FakeMemberRepository()
    rows = asyncio.run(repo.find_by_team("t1"))
    assert rows == [{"userId": "m1", "name": "Sam", "maxWeeklyHours": 20},
                    {"userId": "m2", "name": "new@x.com", "maxWeeklyHours": None}]
 