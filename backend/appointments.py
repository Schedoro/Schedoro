 
 
from abc import ABC, abstractmethod
from datetime import date, datetime, time, timedelta, timezone
 
from bson import ObjectId
from fastapi import APIRouter, HTTPException, Query, status
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase
 
from auth import CurrentUser
from db import Database
from members import MANAGERS, require_role
from models import Appointment, AppointmentIn, AppointmentStatus, AppointmentStatusUpdate
 
 
class AppointmentRepository:
    
 
    def __init__(self, db: AsyncDatabase):
        self.collection = db["appointments"]
 
    async def insert(self, team_id: str, appointment: AppointmentIn, user_id: str) -> Appointment:
        doc = {
            **appointment.model_dump(),
            "teamId": team_id,
            "status": AppointmentStatus.Scheduled.value,
            "statusUpdatedBy": user_id,
            "statusUpdatedAt": datetime.now(timezone.utc),
        }
        result = await self.collection.insert_one(doc)
        doc["_id"] = result.inserted_id
        return _to_appointment(doc)
 
    async def find_by_assignee_and_time(
        self, team_id: str, assignee_ids: list[str], start: datetime, end: datetime, exclude_id: str | None = None
    ) -> list[Appointment]:
        
        query = {
            "teamId": team_id,
            "assigneeIds": {"$in": assignee_ids},
            "status": {"$ne": AppointmentStatus.Cancelled.value},
            "start": {"$lt": end},
            "end": {"$gt": start},
        }
        if exclude_id and ObjectId.is_valid(exclude_id):
            query["_id"] = {"$ne": ObjectId(exclude_id)}
        cursor = self.collection.find(query)
        return [_to_appointment(doc) async for doc in cursor]
 
    async def find_by_date_range(self, team_id: str, start: datetime, end: datetime) -> list[Appointment]:
        cursor = self.collection.find({"teamId": team_id, "start": {"$gte": start, "$lt": end}}).sort("start", 1)
        return [_to_appointment(doc) async for doc in cursor]
 
    async def get(self, team_id: str, appointment_id: str) -> Appointment | None:
        if not ObjectId.is_valid(appointment_id):
            return None
        doc = await self.collection.find_one({"_id": ObjectId(appointment_id), "teamId": team_id})
        return _to_appointment(doc) if doc else None
 
    async def update(self, team_id: str, appointment_id: str, appointment: AppointmentIn) -> Appointment | None:
        """Replaces the editable fields (job, workers, start, end, notes). Status is left as it is."""
        if not ObjectId.is_valid(appointment_id):
            return None
        doc = await self.collection.find_one_and_update(
            {"_id": ObjectId(appointment_id), "teamId": team_id},
            {"$set": appointment.model_dump()},
            return_document=ReturnDocument.AFTER,
        )
        return _to_appointment(doc) if doc else None
 
    async def update_status(
        self, team_id: str, appointment_id: str, new_status: AppointmentStatus, user_id: str
    ) -> Appointment | None:
        if not ObjectId.is_valid(appointment_id):
            return None
        doc = await self.collection.find_one_and_update(
            {"_id": ObjectId(appointment_id), "teamId": team_id},
            {"$set": {
                "status": new_status.value,
                "statusUpdatedBy": user_id,
                "statusUpdatedAt": datetime.now(timezone.utc),
            }},
            return_document=ReturnDocument.AFTER,
        )
        return _to_appointment(doc) if doc else None
 
    async def delete(self, team_id: str, appointment_id: str) -> bool:
        """True if an appointment was deleted."""
        if not ObjectId.is_valid(appointment_id):
            return False
        result = await self.collection.delete_one({"_id": ObjectId(appointment_id), "teamId": team_id})
        return result.deleted_count == 1
 
 
def _to_appointment(doc: dict) -> Appointment:
    doc = dict(doc)
    doc["appointmentId"] = str(doc.pop("_id"))
    return Appointment.model_validate(doc)
 
 
class AppointmentValidator:
    """Business rules checked before an appointment is saved."""
 
    def __init__(self, repository: AppointmentRepository):
        self.repository = repository
 
    def validate_time(self, start: datetime, end: datetime) -> bool:
        return start < end
 
    async def check_double_booking(
        self, team_id: str, assignee_ids: list[str], start: datetime, end: datetime, exclude_id: str | None = None
    ) -> bool:
        
        clashes = await self.repository.find_by_assignee_and_time(team_id, assignee_ids, start, end, exclude_id)
        return len(clashes) == 0
 
 
class IAppointmentService(ABC):
    
 
    @abstractmethod
    async def create_appointment(self, team_id: str, data: AppointmentIn, user_id: str) -> Appointment: ...
 
    @abstractmethod
    async def get_appointments(self, team_id: str, day: date, days: int = 1) -> list[Appointment]: ...
 
    @abstractmethod
    async def get_appointment(self, team_id: str, appointment_id: str) -> Appointment: ...
 
    @abstractmethod
    async def update_appointment(self, team_id: str, appointment_id: str, data: AppointmentIn) -> Appointment: ...
 
    @abstractmethod
    async def update_status(
        self, team_id: str, appointment_id: str, new_status: AppointmentStatus, user_id: str
    ) -> Appointment: ...
 
    @abstractmethod
    async def delete_appointment(self, team_id: str, appointment_id: str) -> None: ...
 
 
class AppointmentService(IAppointmentService):
    def __init__(self, validator: AppointmentValidator, repository: AppointmentRepository):
        self.validator = validator
        self.repository = repository
 
    async def create_appointment(self, team_id: str, data: AppointmentIn, user_id: str) -> Appointment:
        if not self.validator.validate_time(data.start, data.end):
            raise HTTPException(422, detail="End time must be after start time")
        if not await self.validator.check_double_booking(team_id, data.assigneeIds, data.start, data.end):
            raise HTTPException(status.HTTP_409_CONFLICT, detail="Worker already booked at that time")
        return await self.repository.insert(team_id, data, user_id)
 
    async def get_appointments(self, team_id: str, day: date, days: int = 1) -> list[Appointment]:
        start = datetime.combine(day, time.min)
        return await self.repository.find_by_date_range(team_id, start, start + timedelta(days=days))
 
    async def get_appointment(self, team_id: str, appointment_id: str) -> Appointment:
        appointment = await self.repository.get(team_id, appointment_id)
        if appointment is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Appointment not found")
        return appointment
 
    async def update_appointment(self, team_id: str, appointment_id: str, data: AppointmentIn) -> Appointment:
        
        await self.get_appointment(team_id, appointment_id)  # 404 if it doesn't exist
        if not self.validator.validate_time(data.start, data.end):
            raise HTTPException(422, detail="End time must be after start time")
        if not await self.validator.check_double_booking(
            team_id, data.assigneeIds, data.start, data.end, exclude_id=appointment_id
        ):
            raise HTTPException(status.HTTP_409_CONFLICT, detail="Worker already booked at that time")
        updated = await self.repository.update(team_id, appointment_id, data)
        if updated is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Appointment not found")
        return updated
 
    async def update_status(
        self, team_id: str, appointment_id: str, new_status: AppointmentStatus, user_id: str
    ) -> Appointment:
        
        updated = await self.repository.update_status(team_id, appointment_id, new_status, user_id)
        if updated is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Appointment not found")
        return updated
 
    async def delete_appointment(self, team_id: str, appointment_id: str) -> None:
        if not await self.repository.delete(team_id, appointment_id):
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Appointment not found")
 
 
router = APIRouter(prefix="/teams/{team_id}/appointments", tags=["appointments"])
 
 
def get_appointment_service(db: AsyncDatabase) -> IAppointmentService:
    
    repository = AppointmentRepository(db)
    return AppointmentService(AppointmentValidator(repository), repository)
 
 
@router.post("", response_model=Appointment, status_code=status.HTTP_201_CREATED)
async def post_appointment(team_id: str, data: AppointmentIn, user_id: CurrentUser, db: Database):
    await require_role(db, team_id, user_id, *MANAGERS)
    return await get_appointment_service(db).create_appointment(team_id, data, user_id)
 
 
@router.get("", response_model=list[Appointment])
async def list_appointments(team_id: str, date: date, user_id: CurrentUser, db: Database, days: int = Query(1, ge=1, le=42)):
    await require_role(db, team_id, user_id)
    return await get_appointment_service(db).get_appointments(team_id, date, days)
 
 
@router.get("/{appointment_id}", response_model=Appointment)
async def get_appointment(team_id: str, appointment_id: str, user_id: CurrentUser, db: Database):
    await require_role(db, team_id, user_id)
    return await get_appointment_service(db).get_appointment(team_id, appointment_id)
 
 
 
@router.put("/{appointment_id}", response_model=Appointment)
async def put_appointment(team_id: str, appointment_id: str, data: AppointmentIn, user_id: CurrentUser, db: Database):
    await require_role(db, team_id, user_id, *MANAGERS)
    return await get_appointment_service(db).update_appointment(team_id, appointment_id, data)
 
 
@router.patch("/{appointment_id}/status", response_model=Appointment)
async def patch_appointment_status(
    team_id: str, appointment_id: str, data: AppointmentStatusUpdate, user_id: CurrentUser, db: Database
):
    await require_role(db, team_id, user_id)  # any member of the team (workers update their own job status)
    return await get_appointment_service(db).update_status(team_id, appointment_id, data.status, user_id)
 
 
@router.delete("/{appointment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_appointment(team_id: str, appointment_id: str, user_id: CurrentUser, db: Database):
    await require_role(db, team_id, user_id, *MANAGERS)
    await get_appointment_service(db).delete_appointment(team_id, appointment_id)
 