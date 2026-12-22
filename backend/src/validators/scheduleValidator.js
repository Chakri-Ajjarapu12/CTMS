const TYPES=['REGULAR','MORNING','AFTERNOON','EVENING','SPECIAL','EVENT'];
const STATUSES=['DRAFT','PUBLISHED','ACTIVE','COMPLETED','CANCELLED','ARCHIVED'];
const DAYS=['MON','TUE','WED','THU','FRI','SAT','SUN'];

function httpError(statusCode,message,errors=[]){const e=new Error(message);e.statusCode=statusCode;e.errors=errors;return e;}
function validDate(value){const trimmed=String(value||'').trim();if(!/^\d{4}-\d{2}-\d{2}$/.test(trimmed))return false;const d=new Date(`${trimmed}T00:00:00Z`);return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===trimmed;}
function validTime(value){return /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(String(value||'').trim());}

function validateSchedulePayload(body,{partial=false}={}){
 const errors=[];
 if(!partial){
  if(!body.schedule_name?.trim())errors.push({field:'schedule_name',message:'Schedule name is required.'});
  if(!body.schedule_code?.trim())errors.push({field:'schedule_code',message:'Schedule code is required.'});
  if(!body.route_id)errors.push({field:'route_id',message:'Route is required.'});
  if(!body.vehicle_id)errors.push({field:'vehicle_id',message:'Vehicle is required.'});
  if(!body.driver_id)errors.push({field:'driver_id',message:'Driver is required.'});
  if(!validTime(body.departure_time))errors.push({field:'departure_time',message:'Enter a valid departure time.'});
  if(!validTime(body.estimated_arrival_time))errors.push({field:'estimated_arrival_time',message:'Enter a valid arrival time.'});
  if(!validDate(body.effective_from))errors.push({field:'effective_from',message:'Schedule start date is required.'});
 }
 if(body.schedule_type!==undefined&&!TYPES.includes(body.schedule_type))errors.push({field:'schedule_type',message:'Select a valid schedule type.'});
 if(body.status!==undefined&&!STATUSES.includes(body.status))errors.push({field:'status',message:'Select a valid schedule status.'});
 if(body.operating_days!==undefined){
  if(!Array.isArray(body.operating_days)||body.operating_days.length===0)errors.push({field:'operating_days',message:'Select at least one operating day.'});
  else if(body.operating_days.some((day)=>!DAYS.includes(day)))errors.push({field:'operating_days',message:'Operating days contain an invalid value.'});
 }
 if(body.effective_from!==undefined&&body.effective_from&&!validDate(body.effective_from))errors.push({field:'effective_from',message:'Enter a valid start date.'});
 if(body.effective_until!==undefined&&body.effective_until&&!validDate(body.effective_until))errors.push({field:'effective_until',message:'Enter a valid end date.'});
 if(body.effective_from&&body.effective_until&&body.effective_until<body.effective_from)errors.push({field:'effective_until',message:'End date cannot be earlier than start date.'});
 if(body.passenger_limit!==undefined&&body.passenger_limit!==null&&body.passenger_limit!==''&&(Number.isNaN(Number(body.passenger_limit))||Number(body.passenger_limit)<=0))errors.push({field:'passenger_limit',message:'Passenger limit must be positive.'});
 if(errors.length)throw httpError(400,'Please correct the schedule information.',errors);
}
module.exports={TYPES,STATUSES,DAYS,validateSchedulePayload};
