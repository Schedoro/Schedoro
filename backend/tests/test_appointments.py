
import asyncio
import os
from datetime import date, datetime

import pytest
from fastapi import HTTPException

os.environ.setdefault("MONGODB_URI", "mongodb://localhost:27017")  # db.py reads it on import, nothing connects
os.environ.setdefault("CLERK_SECRET_KEY", "test")

from analytics import ScheduleSummaryCalculator  # noqa: E402
from appointments import AppointmentService, AppointmentValidator  # noqa: E402
from models import Appointment, AppointmentIn, AppointmentStatus  # noqa: E402

TEAM = "t1"


def at(hour: int, day: int = 23) -> datetime:
    return datetime(2026, 11, day, hour)


class FakeRepository:
    

    def __init__(self):
        self.items: dict[str, Appointment] = {}

    async def insert(self, team_id, data: AppointmentIn, user_id):
        appt = Appointment(**data.model_dump(), appointmentId=f"a{len(self.items) + 1}", teamId=team_id)
        self.items[appt.appointmentId] = appt
        return appt

    async def find_by_assignee_and_time(self, team_id, assignee_ids, start, end, exclude_id=None):
        return [
            a for a in self.items.values()
            if a.teamId == team_id and a.appointmentId != exclude_id
            and set(a.assigneeIds) & set(assignee_ids)
            and a.status != AppointmentStatus.Cancelled
            and a.start < end and a.end > start
        ]

    async def get(self, team_id, appointment_id):
        a = self.items.get(appointment_id)
        return a if a and a.teamId == team_id else None

    async def update(self, team_id, appointment_id, data: AppointmentIn):
        a = await self.get(team_id, appointment_id)
        if a is None:
            return None
        self.items[appointment_id] = a.model_copy(update=data.model_dump())
        return self.items[appointment_id]

    async def update_status(self, team_id, appointment_id, new_status, user_id):
        a = await self.get(team_id, appointment_id)
        if a is None:
            return None
        self.items[appointment_id] = a.model_copy(
            update={"status": new_status, "statusUpdatedBy": user_id, "statusUpdatedAt": datetime.now()}
        )
        return self.items[appointment_id]

    async def delete(self, team_id, appointment_id):
        if await self.get(team_id, appointment_id) is None:
            return False
        del self.items[appointment_id]
        return True


def make_service():
    repo = FakeRepository()
    return AppointmentService(AppointmentValidator(repo), repo), repo


def data(workers, start, end, job="house", notes=""):
    return AppointmentIn(jobId=job, assigneeIds=workers, start=start, end=end, notes=notes)


def run(coro):
    return asyncio.run(coro)


def test_edit_time():
    service, _ = make_service()
    a = run(service.create_appointment(TEAM, data(["joe"], at(9), at(12)), "u1"))
    edited = run(service.update_appointment(TEAM, a.appointmentId, data(["joe"], at(13), at(15))))
    assert (edited.start, edited.end) == (at(13), at(15))


def test_edit_workers():
    service, _ = make_service()
    a = run(service.create_appointment(TEAM, data(["joe"], at(9), at(12)), "u1"))
    edited = run(service.update_appointment(TEAM, a.appointmentId, data(["amy", "joe"], at(9), at(12))))
    assert edited.assigneeIds == ["amy", "joe"]


def test_edit_without_changing_time_does_not_clash_with_itself():
    service, _ = make_service()
    a = run(service.create_appointment(TEAM, data(["joe"], at(9), at(12)), "u1"))
    edited = run(service.update_appointment(TEAM, a.appointmentId, data(["joe"], at(9), at(12), notes="bring keys")))
    assert edited.notes == "bring keys"


def test_edit_into_a_clash_is_rejected():
    service, repo = make_service()
    run(service.create_appointment(TEAM, data(["joe"], at(9), at(12)), "u1"))
    b = run(service.create_appointment(TEAM, data(["joe"], at(13), at(15)), "u1"))
    with pytest.raises(HTTPException) as err:
        run(service.update_appointment(TEAM, b.appointmentId, data(["joe"], at(11), at(14))))
    assert err.value.status_code == 409
    assert repo.items[b.appointmentId].start == at(13)  # unchanged


def test_edit_end_before_start_is_rejected():
    service, _ = make_service()
    a = run(service.create_appointment(TEAM, data(["joe"], at(9), at(12)), "u1"))
    with pytest.raises(HTTPException) as err:
        run(service.update_appointment(TEAM, a.appointmentId, data(["joe"], at(12), at(9))))
    assert err.value.status_code == 422


def test_edit_missing_appointment_is_404():
    service, _ = make_service()
    with pytest.raises(HTTPException) as err:
        run(service.update_appointment(TEAM, "nope", data(["joe"], at(9), at(12))))
    assert err.value.status_code == 404


def test_delete_appointment():
    service, repo = make_service()
    a = run(service.create_appointment(TEAM, data(["joe"], at(9), at(12)), "u1"))
    run(service.delete_appointment(TEAM, a.appointmentId))
    assert repo.items == {}
    # the time is free again
    run(service.create_appointment(TEAM, data(["joe"], at(9), at(12)), "u1"))


def test_delete_missing_appointment_is_404():
    service, _ = make_service()
    with pytest.raises(HTTPException) as err:
        run(service.delete_appointment(TEAM, "nope"))
    assert err.value.status_code == 404


def test_update_status_records_who_and_when():
    service, _ = make_service()
    a = run(service.create_appointment(TEAM, data(["joe"], at(9), at(12)), "u1"))
    updated = run(service.update_status(TEAM, a.appointmentId, AppointmentStatus.Completed, "u2"))
    assert updated.status == AppointmentStatus.Completed
    assert updated.statusUpdatedBy == "u2" and updated.statusUpdatedAt is not None


def test_schedule_summary():
    appts = [
        Appointment(appointmentId="1", teamId=TEAM, jobId="j", assigneeIds=["joe", "amy"], start=at(9), end=at(12)),
        Appointment(appointmentId="2", teamId=TEAM, jobId="j", assigneeIds=["joe"], start=at(13), end=at(14)),
        Appointment(appointmentId="3", teamId=TEAM, jobId="j", assigneeIds=["amy"], start=at(9, 24), end=at(11, 24)),
        Appointment(appointmentId="4", teamId=TEAM, jobId="j", assigneeIds=["amy"], start=at(9, 25), end=at(17, 25),
                    status=AppointmentStatus.Cancelled),
    ]
    members = [{"userId": "joe"}, {"userId": "amy"}, {"userId": "bo"}]
    s = ScheduleSummaryCalculator().calculate(appts, members, date(2026, 11, 1), date(2026, 11, 30))
    assert s.appointmentCount == 3
    assert s.totalHours == 3 * 2 + 1 + 2  # 9 hours worked
    assert s.averageHoursPerWorker == 3  # 9 hours / 3 workers
    assert s.averageAppointmentHours == 2  # (3 + 1 + 2) / 3
    assert s.busiestDay == date(2026, 11, 23)
    assert len(s.appointmentsPerDay) == 30
