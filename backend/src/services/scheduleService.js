const {pool,query}=require('../config/database');
const {notifyUser}=require('./notificationService');

function httpError(statusCode,message,errors=[]){const e=new Error(message);e.statusCode=statusCode;e.errors=errors;return e;}
function conflict(message,errors=[]){return httpError(409,message,errors);}
function notFound(message='Schedule not found.'){return httpError(404,message);}

const DAY_NAMES=['SUN','MON','TUE','WED','THU','FRI','SAT'];
const toMinutes=(time)=>{const p=String(time).split(':').map(Number);return p[0]*60+(p[1]||0)+(p[2]?p[2]/60:0);};
const occurrenceDates=(start,end,days)=>{
 const from=new Date(`${start}T00:00:00Z`);
 const to=new Date(`${(end||start)}T00:00:00Z`);
 const dates=[];
 for(let d=new Date(from);d<=to;d=new Date(d.getTime()+86400000)){
  if(days.includes(DAY_NAMES[d.getUTCDay()]))dates.push(d.toISOString().slice(0,10));
 }
 return dates;
};

async function getSchedule(id){
 const result=await query(`
  SELECT s.*,r.route_name,r.route_code,r.starting_point,r.destination,r.distance_km,r.estimated_duration_minutes,
    v.registration_number,v.vehicle_name,v.vehicle_type,v.seating_capacity,v.status AS vehicle_status,
    dp.employee_id,dp.license_number,dp.license_expiry_date,dp.employment_status,dp.license_verification_status,
    u.full_name AS driver_name,u.email AS driver_email,u.phone AS driver_phone
  FROM schedules s
  JOIN routes r ON r.id=s.route_id
  JOIN vehicles v ON v.id=s.vehicle_id
  JOIN driver_profiles dp ON dp.id=s.driver_id
  JOIN users u ON u.id=dp.user_id
  WHERE s.id=$1 LIMIT 1`,[id]);
 if(!result.rows[0])throw notFound();
 const stops=await query(`
  SELECT s2.stop_name,s2.address,s2.latitude,s2.longitude,rs.stop_sequence
  FROM route_stops rs JOIN stops s2 ON s2.id=rs.stop_id
  WHERE rs.route_id=$1 ORDER BY rs.stop_sequence`,[result.rows[0].route_id]);
 const trips=await query(`SELECT * FROM trips WHERE schedule_id=$1 ORDER BY trip_date DESC LIMIT 100`,[id]);
 const exceptions=await query(`SELECT * FROM schedule_exceptions WHERE schedule_id=$1 ORDER BY exception_date`,[id]);
 return {...result.rows[0],stops:stops.rows,trips:trips.rows,exceptions:exceptions.rows};
}

async function getActiveEntity(client,table,id){
 if(table==='vehicle'){
  const r=await client.query('SELECT id,registration_number,vehicle_name,status,seating_capacity FROM vehicles WHERE id=$1 LIMIT 1',[id]);
  if(!r.rowCount)throw httpError(400,'Selected vehicle does not exist.');
  if(!['AVAILABLE','ON_TRIP'].includes(r.rows[0].status))throw httpError(409,`Vehicle ${r.rows[0].registration_number} is not eligible for assignment.`);
  return r.rows[0];
 }
 const r=await client.query(`
  SELECT dp.id,dp.employee_id,dp.license_number,dp.license_expiry_date,dp.employment_status,
    dp.license_verification_status,u.is_active
  FROM driver_profiles dp JOIN users u ON u.id=dp.user_id WHERE dp.id=$1 LIMIT 1`,[id]);
 if(!r.rowCount)throw httpError(400,'Selected driver does not exist.');
 const d=r.rows[0];
 if(!d.is_active||d.employment_status!=='ACTIVE')throw httpError(409,`Driver ${d.employee_id} is not active.`);
 if(d.license_expiry_date<new Date().toISOString().slice(0,10))throw httpError(409,`Driver ${d.employee_id} has an expired license.`);
 if(d.license_verification_status!=='VERIFIED')throw httpError(409,`Driver ${d.employee_id} must have a verified license.`);
 return d;
}

async function checkConflicts(client,body,excludeScheduleId=null){
 const start=body.effective_from;
 const end=body.effective_until||start;
 const days=body.operating_days||[];
 const dates=occurrenceDates(start,end,days);
 if(!dates.length)throw httpError(400,'The schedule validity period does not contain a selected operating day.');
 const departure=toMinutes(body.departure_time);
 let arrival=toMinutes(body.estimated_arrival_time);
 const overnight=arrival<=departure;
 const duration=overnight?1440-departure+arrival:arrival-departure;

 const conflicting=[];
 const bufferMinutes=Number(process.env.SCHEDULE_TURNAROUND_MINUTES||15);
 const existing=await client.query(`
  SELECT s.id,s.schedule_name,s.schedule_code,s.vehicle_id,s.driver_id,s.departure_time,
    s.estimated_arrival_time,s.operating_days,s.effective_from,s.effective_until
  FROM schedules s
  WHERE s.status IN ('PUBLISHED','ACTIVE')
    AND s.effective_until IS NOT NULL AND s.effective_until>= $1
    AND s.effective_from<= $2
    ${excludeScheduleId?'AND s.id<>$3':''}
  ORDER BY s.effective_from`,
  excludeScheduleId?[start,end,excludeScheduleId]:[start,end]);

 for(const schedule of existing.rows){
  const overlapDates=dates.filter((date)=>{
   if(date<schedule.effective_from||date>(schedule.effective_until||schedule.effective_from))return false;
   const iso=new Date(`${date}T00:00:00Z`).getUTCDay();
   return schedule.operating_days.includes(DAY_NAMES[iso]);
  });
  if(!overlapDates.length)continue;
  const existingDeparture=toMinutes(schedule.departure_time);
  let existingArrival=toMinutes(schedule.estimated_arrival_time);
  const existingOvernight=existingArrival<=existingDeparture;
  const existingEnd=existingOvernight?existingArrival+1440:existingArrival;
  const endMinutes=overnight?departure+duration:arrival;
  const thisStart=departure-bufferMinutes;
  const thisEnd=endMinutes+bufferMinutes;
  const existingStart=existingDeparture-bufferMinutes;
  const existingEndBuffered=existingEnd+bufferMinutes;
  if(thisStart<existingEndBuffered&&thisEnd>existingStart){
   if(schedule.vehicle_id===body.vehicle_id)conflicting.push({type:'VEHICLE',schedule_id:schedule.id,schedule_name:schedule.schedule_name,message:`Vehicle conflicts with schedule ${schedule.schedule_code||schedule.schedule_name}.`});
   if(schedule.driver_id===body.driver_id)conflicting.push({type:'DRIVER',schedule_id:schedule.id,schedule_name:schedule.schedule_name,message:`Driver conflicts with schedule ${schedule.schedule_code||schedule.schedule_name}.`});
  }
 }

 const tripResult=await client.query(`
  SELECT t.id,t.vehicle_id,t.driver_id,t.trip_date,t.scheduled_start_time,t.scheduled_end_time
  FROM trips t
  WHERE t.trip_status IN ('SCHEDULED','IN_PROGRESS','DELAYED')
    AND t.trip_date>= $1 AND t.trip_date<= $2`,[start,end]);
 for(const trip of tripResult.rows){
  const iso=new Date(`${trip.trip_date.toISOString?trip.trip_date.toISOString().slice(0,10):String(trip.trip_date).slice(0,10)}T00:00:00Z`).getUTCDay();
  if(!dates.includes(trip.trip_date.toISOString?trip.trip_date.toISOString().slice(0,10):String(trip.trip_date).slice(0,10)))continue;
  if(!trip.scheduled_start_time)continue;
  const tripStart=toMinutes(trip.scheduled_start_time);
  const tripEnd=trip.scheduled_end_time?toMinutes(trip.scheduled_end_time):tripStart+60;
  const endMinutes=overnight?departure+duration:arrival;
  if(departure-bufferMinutes<tripEnd+bufferMinutes&&endMinutes+bufferMinutes>tripStart-bufferMinutes){
   if(trip.vehicle_id===body.vehicle_id)conflicting.push({type:'VEHICLE',trip_id:trip.id,message:'Vehicle conflicts with an existing active trip.'});
   if(trip.driver_id===body.driver_id)conflicting.push({type:'DRIVER',trip_id:trip.id,message:'Driver conflicts with an existing active trip.'});
  }
 }
 if(conflicting.length)throw conflict('Assignment conflict detected.',conflicting);
 return {occurrence_count:dates.length,first_occurrence:dates[0],last_occurrence:dates[dates.length-1]};
}

async function validateAssignmentEntities(client,body){
 const route=await client.query('SELECT id,status FROM routes WHERE id=$1 LIMIT 1',[body.route_id]);
 if(!route.rowCount)throw httpError(400,'Selected route does not exist.');
 if(route.rows[0].status!=='ACTIVE')throw httpError(409,'Only active routes can be assigned to published schedules.');
 const vehicle=await getActiveEntity(client,'vehicle',body.vehicle_id);
 const limit=body.passenger_limit!==undefined&&body.passenger_limit!==null&&body.passenger_limit!==''?Number(body.passenger_limit):null;
 if(limit&&limit>vehicle.seating_capacity)throw httpError(409,`Passenger limit exceeds vehicle capacity (${vehicle.seating_capacity}).`);
 await getActiveEntity(client,'driver',body.driver_id);
}

async function createSchedule(body,actorId){
 const duplicate=await query('SELECT id FROM schedules WHERE LOWER(schedule_code)=LOWER($1) LIMIT 1',[body.schedule_code.trim()]);
 if(duplicate.rowCount)throw conflict('A schedule with this schedule code already exists.');
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))",[body.vehicle_id,body.driver_id]);
  await validateAssignmentEntities(client,body);
  const conflictInfo=await checkConflicts(client,body);
  const result=await client.query(`
   INSERT INTO schedules(schedule_name,schedule_code,route_id,vehicle_id,driver_id,
    schedule_type,departure_time,estimated_arrival_time,operating_days,effective_from,effective_until,
    passenger_limit,status,description,created_by,is_active)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,TRUE) RETURNING *`,
   [body.schedule_name.trim(),body.schedule_code.trim(),body.route_id,body.vehicle_id,body.driver_id,
    body.schedule_type||'REGULAR',body.departure_time,body.estimated_arrival_time,body.operating_days,
    body.effective_from,body.effective_until||null,body.passenger_limit||null,body.status||'DRAFT',
    body.description?.trim()||null,actorId]);
  await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,new_values)
   VALUES($1,'CREATE','SCHEDULE',$2,$3::jsonb)`,
   [actorId,result.rows[0].id,JSON.stringify(body)]);
  await client.query('COMMIT');
  return {...result.rows[0],...conflictInfo};
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}

async function listSchedules({search,status,routeId,vehicleId,driverId,from,to,page=1,limit=10}){
 const values=[],where=[];
 if(search){values.push(`%${search.trim()}%`);where.push(`(s.schedule_name ILIKE $${values.length} OR s.schedule_code ILIKE $${values.length})`);}
 if(status){values.push(status);where.push(`s.status=$${values.length}`);}
 if(routeId){values.push(routeId);where.push(`s.route_id=$${values.length}`);}
 if(vehicleId){values.push(vehicleId);where.push(`s.vehicle_id=$${values.length}`);}
 if(driverId){values.push(driverId);where.push(`s.driver_id=$${values.length}`);}
 if(from){values.push(from);where.push(`s.effective_from>= $${values.length}`);}
 if(to){values.push(to);where.push(`(s.effective_until IS NULL OR s.effective_until<= $${values.length})`);}
 const whereSql=where.length?`WHERE ${where.join(' AND ')}`:'';
 const count=await query(`SELECT COUNT(*)::INTEGER AS total FROM schedules s ${whereSql}`,values);
 values.push(limit);const limitIndex=values.length;
 values.push((page-1)*limit);const offsetIndex=values.length;
 const result=await query(`
  SELECT s.*,r.route_name,r.route_code,r.starting_point,r.destination,v.registration_number,v.vehicle_name,
    dp.employee_id,u.full_name AS driver_name
  FROM schedules s
  JOIN routes r ON r.id=s.route_id JOIN vehicles v ON v.id=s.vehicle_id
  JOIN driver_profiles dp ON dp.id=s.driver_id JOIN users u ON u.id=dp.user_id
  ${whereSql}
  ORDER BY s.effective_from DESC,s.departure_time ASC
  LIMIT $${limitIndex} OFFSET $${offsetIndex}`,values);
 return {items:result.rows,pagination:{page,limit,total:count.rows[0].total,total_pages:Math.ceil(count.rows[0].total/limit)}};
}

async function updateSchedule(id,body,actorId){
 const existing=await getSchedule(id);
 const duplicate=body.schedule_code?await query('SELECT id FROM schedules WHERE LOWER(schedule_code)=LOWER($1) AND id<>$2 LIMIT 1',[body.schedule_code.trim(),id]):{rowCount:0};
 if(duplicate.rowCount)throw conflict('A schedule with this schedule code already exists.');
 const merged={
  ...existing,
  schedule_name:body.schedule_name??existing.schedule_name,
  schedule_code:body.schedule_code??existing.schedule_code,
  route_id:body.route_id??existing.route_id,
  vehicle_id:body.vehicle_id??existing.vehicle_id,
  driver_id:body.driver_id??existing.driver_id,
  schedule_type:body.schedule_type??existing.schedule_type,
  departure_time:body.departure_time??existing.departure_time,
  estimated_arrival_time:body.estimated_arrival_time??existing.estimated_arrival_time,
  operating_days:body.operating_days??existing.operating_days,
  effective_from:body.effective_from??existing.effective_from,
  effective_until:body.effective_until===undefined?existing.effective_until:body.effective_until,
  passenger_limit:body.passenger_limit===undefined?existing.passenger_limit:body.passenger_limit,
  status:body.status??existing.status,
  description:body.description===undefined?existing.description:body.description,
 };
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',[merged.vehicle_id,merged.driver_id]);
  await validateAssignmentEntities(client,merged);
  await checkConflicts(client,merged,id);
  await client.query(`
   UPDATE schedules SET schedule_name=$1,schedule_code=$2,route_id=$3,vehicle_id=$4,driver_id=$5,
    schedule_type=$6,departure_time=$7,estimated_arrival_time=$8,operating_days=$9,
    effective_from=$10,effective_until=$11,passenger_limit=$12,status=$13,description=$14,
    updated_at=NOW() WHERE id=$15`,
   [merged.schedule_name,merged.schedule_code,merged.route_id,merged.vehicle_id,merged.driver_id,
    merged.schedule_type,merged.departure_time,merged.estimated_arrival_time,merged.operating_days,
    merged.effective_from,merged.effective_until||null,merged.passenger_limit||null,merged.status,
    merged.description||null,id]);
  await client.query(`INSERT INTO schedule_change_logs(schedule_id,changed_by,change_type,old_values,new_values,reason)
   VALUES($1,$2,'UPDATE',$3::jsonb,$4::jsonb,$5)`,
   [id,actorId,JSON.stringify(existing),JSON.stringify(body),body.reason||null]);
  await client.query('COMMIT');
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 return getSchedule(id);
}

async function changeStatus(id,status,actorId,reason=null){
 await getSchedule(id);
 if(!['DRAFT','PUBLISHED','ACTIVE','COMPLETED','CANCELLED','ARCHIVED'].includes(status))throw httpError(400,'Invalid schedule status.');
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  if(status==='PUBLISHED'||status==='ACTIVE')await validateAssignmentEntities(client,await getSchedule(id));
  await client.query(`UPDATE schedules SET status=$1,is_active=$2,cancellation_reason=$3,
    cancelled_by=$4,cancelled_at=CASE WHEN $1='CANCELLED' THEN NOW() ELSE cancelled_at END,
    updated_at=NOW() WHERE id=$5`,
   [status,status==='PUBLISHED'||status==='ACTIVE',reason,status==='CANCELLED'?actorId:null,id]);
  await client.query(`INSERT INTO schedule_change_logs(schedule_id,changed_by,change_type,old_values,new_values,reason)
   VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6)`,
   [id,actorId,status==='CANCELLED'?'CANCEL':'STATUS_CHANGE',JSON.stringify({status:(await getSchedule(id)).status}),JSON.stringify({status}),reason]);
  if(status==='CANCELLED'){
   await client.query(`UPDATE trips SET trip_status='CANCELLED',updated_at=NOW()
    WHERE schedule_id=$1 AND trip_status IN ('SCHEDULED','DELAYED') AND trip_date>=CURRENT_DATE`,[id]);
  }
  await client.query('COMMIT');
  if(status==='CANCELLED'){
   const sch=await getSchedule(id);
   const drv=await query('SELECT user_id FROM driver_profiles WHERE id=$1 LIMIT 1',[sch.driver_id]);
   if(drv.rows[0])notifyUser({userId:drv.rows[0].user_id,title:`Schedule ${sch.schedule_code} Cancelled`,message:`Schedule ${sch.schedule_name} was cancelled.${reason?` Reason: ${reason}`:''}`,notificationType:'SCHEDULE_CANCELLED',category:'SCHEDULE_CANCELLED',referenceType:'SCHEDULE',referenceId:id,dedupKey:`sch-cancel-drv:${id}`}).catch(()=>{});
   const pax=await query(`SELECT DISTINCT user_id FROM passenger_allocations WHERE schedule_id=$1 AND allocation_status='ACTIVE'`,[id]);
   for(const p of pax.rows)notifyUser({userId:p.user_id,title:`Schedule ${sch.schedule_code} Cancelled`,message:`Your scheduled bus (${sch.schedule_name}) was cancelled.${reason?` Reason: ${reason}`:''}`,notificationType:'SCHEDULE_CANCELLED',category:'SCHEDULE_CANCELLED',referenceType:'SCHEDULE',referenceId:id,dedupKey:`sch-cancel-pax:${id}:${p.user_id}`}).catch(()=>{});
  }
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 return getSchedule(id);
}

async function publishSchedule(id,actorId){
 const schedule=await getSchedule(id);
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await validateAssignmentEntities(client,schedule);
  await checkConflicts(client,schedule,id);
  await client.query(`UPDATE schedules SET status='PUBLISHED',is_active=TRUE,updated_at=NOW() WHERE id=$1`,[id]);
  const today=new Date();
  const generationEnd=new Date(today.getTime()+90*86400000);
  const start=schedule.effective_from>today.toISOString().slice(0,10)?schedule.effective_from:today.toISOString().slice(0,10);
  const end=schedule.effective_until&&schedule.effective_until<generationEnd.toISOString().slice(0,10)?schedule.effective_until:generationEnd.toISOString().slice(0,10);
  const dates=occurrenceDates(start,end,schedule.operating_days);
  for(const date of dates){
   await client.query(`
    INSERT INTO trips(schedule_id,route_id,vehicle_id,driver_id,trip_date,scheduled_start_time,scheduled_end_time,trip_status)
    SELECT $1,$2,$3,$4,$5,$6,$7,'SCHEDULED'
    WHERE NOT EXISTS (
      SELECT 1 FROM trips
      WHERE schedule_id=$1 AND trip_date=$5
    )`,
    [id,schedule.route_id,schedule.vehicle_id,schedule.driver_id,date,schedule.departure_time,schedule.estimated_arrival_time]);
  }
  await client.query(`INSERT INTO schedule_change_logs(schedule_id,changed_by,change_type,new_values)
   VALUES($1,$2,'PUBLISH',$3::jsonb)`,
   [id,actorId,JSON.stringify({status:'PUBLISHED',generated_trip_count:dates.length})]);
  await client.query('COMMIT');
  const drv=await query('SELECT user_id FROM driver_profiles WHERE id=$1 LIMIT 1',[schedule.driver_id]);
  if(drv.rows[0])notifyUser({userId:drv.rows[0].user_id,title:`Schedule ${schedule.schedule_code} Published`,message:`You are assigned to published schedule ${schedule.schedule_name} (${schedule.departure_time}).`,notificationType:'SCHEDULE_PUBLISHED',category:'SCHEDULE_PUBLISHED',referenceType:'SCHEDULE',referenceId:id,dedupKey:`sch-pub-drv:${id}`}).catch(()=>{});
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 return getSchedule(id);
}

async function cancelSchedule(id,actorId,reason){
 if(!reason?.trim())throw httpError(400,'A cancellation reason is required.');
 return changeStatus(id,'CANCELLED',actorId,reason.trim());
}

async function archiveSchedule(id,actorId){
 return changeStatus(id,'ARCHIVED',actorId);
}

async function getStats(){
 const r=await query(`
  SELECT COUNT(*)::INTEGER AS total,
   COUNT(*) FILTER(WHERE status='ACTIVE')::INTEGER AS active,
   COUNT(*) FILTER(WHERE status='PUBLISHED')::INTEGER AS published,
   COUNT(*) FILTER(WHERE status='DRAFT')::INTEGER AS draft,
   COUNT(*) FILTER(WHERE status='CANCELLED')::INTEGER AS cancelled,
   (SELECT COUNT(*)::INTEGER FROM trips WHERE trip_date=CURRENT_DATE AND trip_status IN ('SCHEDULED','IN_PROGRESS','DELAYED')) AS today_trips
  FROM schedules`);
 return r.rows[0];
}

async function getAvailableVehicles(){
 const r=await query(`
 SELECT id,registration_number,vehicle_name,vehicle_type,seating_capacity,status
 FROM vehicles
 WHERE status IN ('AVAILABLE','ON_TRIP') AND status<> 'INACTIVE'
 ORDER BY vehicle_name`);
 return r.rows.filter((v)=>v.status==='AVAILABLE');
}

async function getAvailableDrivers(){
 const r=await query(`
 SELECT dp.id,dp.employee_id,dp.license_number,dp.license_expiry_date,
   dp.employment_status,dp.license_verification_status,u.full_name,u.is_active
 FROM driver_profiles dp JOIN users u ON u.id=dp.user_id
 WHERE u.is_active=TRUE AND dp.employment_status='ACTIVE'
   AND dp.license_verification_status='VERIFIED'
   AND dp.license_expiry_date>=CURRENT_DATE
 ORDER BY u.full_name`);
 return r.rows;
}

async function checkConflictsApi(body){
 const client=await pool.connect();
 try{
 await client.query('BEGIN');
 await validateAssignmentEntities(client,body);
 const result=await checkConflicts(client,body,body.exclude_schedule_id||null);
 await client.query('COMMIT');
 return result;
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}

async function getCalendar({from,to,routeId,vehicleId,driverId,status}){
 const values=[from||new Date().toISOString().slice(0,10),to||new Date(Date.now()+30*86400000).toISOString().slice(0,10)];
 const where=['s.effective_from<= $2','(s.effective_until IS NULL OR s.effective_until>= $1)'];
 if(routeId){values.push(routeId);where.push(`s.route_id=$${values.length}`);}
 if(vehicleId){values.push(vehicleId);where.push(`s.vehicle_id=$${values.length}`);}
 if(driverId){values.push(driverId);where.push(`s.driver_id=$${values.length}`);}
 if(status){values.push(status);where.push(`s.status=$${values.length}`);}
 const r=await query(`
 SELECT s.id,s.schedule_name,s.schedule_code,s.departure_time,s.estimated_arrival_time,
   s.operating_days,s.effective_from,s.effective_until,s.status,
   r.route_name,v.registration_number,v.vehicle_name,u.full_name AS driver_name
 FROM schedules s JOIN routes r ON r.id=s.route_id
 JOIN vehicles v ON v.id=s.vehicle_id JOIN driver_profiles dp ON dp.id=s.driver_id
 JOIN users u ON u.id=dp.user_id
 WHERE ${where.join(' AND ')}
 ORDER BY s.effective_from,s.departure_time`,values);
 const entries=[];
 for(const schedule of r.rows){
 const dates=occurrenceDates(from||schedule.effective_from,to||schedule.effective_until||to||schedule.effective_from,schedule.operating_days);
 for(const date of dates){
  if(date<schedule.effective_from||(schedule.effective_until&&date>schedule.effective_until))continue;
  entries.push({...schedule,date});
 }
 }
 return {entries};
}

async function getRoleSchedules(role,userId,{page=1,limit=50}={}){
 if(role==='DRIVER'){
 const profile=await query('SELECT id FROM driver_profiles WHERE user_id=$1 LIMIT 1',[userId]);
 if(!profile.rowCount)throw notFound('Driver profile not found.');
 return listSchedules({driverId:profile.rows[0].id,status:'PUBLISHED',page,limit});
 }
 const r=await query(`
 SELECT s.*,r.route_name,r.route_code,r.starting_point,r.destination,
   v.registration_number,v.vehicle_name,dp.employee_id,u.full_name AS driver_name
 FROM schedules s JOIN routes r ON r.id=s.route_id
 JOIN vehicles v ON v.id=s.vehicle_id JOIN driver_profiles dp ON dp.id=s.driver_id
 JOIN users u ON u.id=dp.user_id
 WHERE s.status IN ('PUBLISHED','ACTIVE')
 ORDER BY s.effective_from DESC,s.departure_time ASC
 LIMIT $1 OFFSET $2`,
 [limit,(page-1)*limit]);
 return {items:r.rows,pagination:{page,limit,total:r.rows.length,total_pages:Math.ceil(r.rows.length/limit)}};
}

async function getDriverSchedule(driverUserId,id){
 const profile=await query('SELECT id FROM driver_profiles WHERE user_id=$1 LIMIT 1',[driverUserId]);
 if(!profile.rowCount)throw notFound('Driver profile not found.');
 const schedule=await getSchedule(id);
 if(schedule.driver_id!==profile.rows[0].id)throw httpError(403,'You can only access schedules assigned to you.');
 return schedule;
}

module.exports={
 createSchedule,listSchedules,getSchedule,updateSchedule,changeStatus,publishSchedule,cancelSchedule,archiveSchedule,
 getStats,getAvailableVehicles,getAvailableDrivers,checkConflictsApi,getCalendar,getRoleSchedules,getDriverSchedule
};
