const {pool,query}=require('../config/database');
const env=require('../config/env');

function httpError(statusCode,message,errors=[]){const err=new Error(message);err.statusCode=statusCode;err.errors=errors;return err;}
function conflict(message){return httpError(409,message);}
function notFound(message='Route not found.'){return httpError(404,message);}

async function getRoute(id){
  const routeResult=await query('SELECT * FROM routes WHERE id=$1 LIMIT 1',[id]);
  if(!routeResult.rows[0])throw notFound();
  const stopsResult=await query(`
    SELECT s.id,s.stop_name,s.stop_code,s.address,s.latitude,s.longitude,
      s.is_active AS stop_active,s.notes AS stop_notes,
      rs.id AS route_stop_id,rs.stop_sequence,rs.distance_from_start_km,
      rs.estimated_arrival_offset_minutes,rs.pickup_enabled,rs.dropoff_enabled,
      rs.is_active,rs.notes
    FROM route_stops rs JOIN stops s ON s.id=rs.stop_id
    WHERE rs.route_id=$1
    ORDER BY rs.stop_sequence ASC,rs.created_at ASC`,[id]);
  return {...routeResult.rows[0],stops:stopsResult.rows};
}

async function createRoute(body,actorId){
  const duplicate=await query('SELECT id FROM routes WHERE LOWER(route_code)=LOWER($1) LIMIT 1',[body.route_code.trim()]);
  if(duplicate.rowCount)throw conflict('A route with this route code already exists.');
  const result=await query(`
    INSERT INTO routes (
      route_name,route_code,starting_point,destination,description,
      distance_km,estimated_duration_minutes,route_type,status,route_geometry,created_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [body.route_name.trim(),body.route_code.trim(),body.starting_point.trim(),body.destination.trim(),
     body.description?.trim()||null,body.distance_km||null,body.estimated_duration_minutes||null,
     body.route_type||'REGULAR',body.status||'ACTIVE',body.route_geometry||null,actorId]);
  await query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,new_values)
    VALUES($1,'CREATE','ROUTE',$2,$3::jsonb)`,
    [actorId,result.rows[0].id,JSON.stringify({route_code:body.route_code,route_name:body.route_name})]);
  return result.rows[0];
}

async function listRoutes({search,status,routeType,page=1,limit=10,sort='created_at',order='desc'}){
  const values=[],where=[];
  if(search){values.push(`%${search.trim()}%`);where.push(`(r.route_name ILIKE $${values.length} OR r.route_code ILIKE $${values.length})`);}
  if(status){values.push(status);where.push(`r.status=$${values.length}`);}
  if(routeType){values.push(routeType);where.push(`r.route_type=$${values.length}`);}
  const whereSql=where.length?`WHERE ${where.join(' AND ')}`:'';
  const count=await query(`SELECT COUNT(*)::INTEGER AS total FROM routes r ${whereSql}`,values);
  values.push(limit);const limitIndex=values.length;
  values.push((page-1)*limit);const offsetIndex=values.length;
  const columns={created_at:'r.created_at',route_name:'r.route_name',route_code:'r.route_code',distance_km:'r.distance_km'};
  const sortSql=columns[sort]||columns.created_at;
  const direction=String(order).toLowerCase()==='asc'?'ASC':'DESC';
  const result=await query(`
    SELECT r.*,COUNT(rs.id)::INTEGER AS stop_count
    FROM routes r LEFT JOIN route_stops rs ON rs.route_id=r.id
    ${whereSql}
    GROUP BY r.id
    ORDER BY ${sortSql} ${direction}
    LIMIT $${limitIndex} OFFSET $${offsetIndex}`,values);
  return {items:result.rows,pagination:{page,limit,total:count.rows[0].total,total_pages:Math.ceil(count.rows[0].total/limit)}};
}

async function updateRoute(id,body,actorId){
  await getRoute(id);
  if(body.route_code){
    const duplicate=await query('SELECT id FROM routes WHERE LOWER(route_code)=LOWER($1) AND id<>$2 LIMIT 1',[body.route_code.trim(),id]);
    if(duplicate.rowCount)throw conflict('A route with this route code already exists.');
  }
  const fields=[
    ['route_name',body.route_name?.trim()],['route_code',body.route_code?.trim()],
    ['starting_point',body.starting_point?.trim()],['destination',body.destination?.trim()],
    ['description',body.description?.trim()||null],['distance_km',body.distance_km||null],
    ['estimated_duration_minutes',body.estimated_duration_minutes||null],
    ['route_type',body.route_type],['status',body.status],['route_geometry',body.route_geometry||null],
  ];
  const present=fields.filter(([,value])=>value!==undefined);
  if(!present.length)return getRoute(id);
  const setSql=present.map(([,],i)=>`${present[i][0]}=$${i+1}`).join(',');
  const values=present.map(([,value])=>value);values.push(id);
  const result=await query(`UPDATE routes SET ${setSql},updated_at=NOW() WHERE id=$${values.length} RETURNING *`,values);
  await query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,new_values)
    VALUES($1,'UPDATE','ROUTE',$2,$3::jsonb)`,
    [actorId,id,JSON.stringify(body)]);
  return getRoute(result.rows[0].id);
}

async function changeRouteStatus(id,status,actorId){
  await getRoute(id);
  if(!['ACTIVE','INACTIVE','ARCHIVED'].includes(status))throw httpError(400,'Invalid route status.');
  if(status==='INACTIVE'||status==='ARCHIVED'){
    const activeTrips=await query(`SELECT id FROM trips WHERE route_id=$1 AND trip_status IN ('SCHEDULED','IN_PROGRESS','DELAYED') LIMIT 1`,[id]);
    if(activeTrips.rowCount)throw conflict('Route cannot be deactivated or archived while active trips exist.');
  }
  const result=await query('UPDATE routes SET status=$1,updated_at=NOW() WHERE id=$2 RETURNING *',[status,id]);
  await query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,new_values)
    VALUES($1,'CHANGE_STATUS','ROUTE',$2,$3::jsonb)`,
    [actorId,id,JSON.stringify({status})]);
  return result.rows[0];
}

async function archiveRoute(id,actorId){return changeRouteStatus(id,'ARCHIVED',actorId);}

async function getStats(){
  const result=await query(`
    SELECT
      COUNT(*)::INTEGER AS total,
      COUNT(*) FILTER(WHERE status='ACTIVE')::INTEGER AS active,
      COUNT(*) FILTER(WHERE status='INACTIVE')::INTEGER AS inactive,
      (SELECT COUNT(*)::INTEGER FROM stops WHERE is_active=TRUE) AS total_stops,
      COUNT(*) FILTER(WHERE status='ARCHIVED')::INTEGER AS archived
    FROM routes`);
  return result.rows[0];
}

async function addStop(routeId,body,actorId){
  await getRoute(routeId);
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    let stopResult;
    if(body.stop_id){
      stopResult=await client.query('SELECT * FROM stops WHERE id=$1 LIMIT 1',[body.stop_id]);
      if(!stopResult.rowCount)throw notFound('Bus stop not found.');
    }else{
      stopResult=await client.query(`
        INSERT INTO stops(stop_name,stop_code,address,latitude,longitude,notes,is_active)
        VALUES($1,$2,$3,$4,$5,$6,TRUE) RETURNING *`,
        [body.stop_name.trim(),body.stop_code?.trim()||null,body.address?.trim()||null,
         Number(body.latitude),Number(body.longitude),body.notes?.trim()||null]);
    }
    const stop=stopResult.rows[0];
    const sequence=body.sequence_number?Number(body.sequence_number):
      (await client.query('SELECT COALESCE(MAX(stop_sequence),0)+1 AS next FROM route_stops WHERE route_id=$1',[routeId])).rows[0].next;
    const existing=await client.query('SELECT id FROM route_stops WHERE route_id=$1 AND stop_id=$2 LIMIT 1',[routeId,stop.id]);
    if(existing.rowCount)throw conflict('This stop is already assigned to the route.');
    await client.query('UPDATE route_stops SET stop_sequence=stop_sequence+1000,updated_at=NOW() WHERE route_id=$1 AND stop_sequence>= $2',[routeId,sequence]);
    await client.query('UPDATE route_stops SET stop_sequence=stop_sequence-999,updated_at=NOW() WHERE route_id=$1 AND stop_sequence>1000',[routeId]);
    const link=await client.query(`
      INSERT INTO route_stops(route_id,stop_id,stop_sequence,distance_from_start_km,
        estimated_arrival_offset_minutes,pickup_enabled,dropoff_enabled,is_active,notes)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [routeId,stop.id,sequence,Number(body.distance_from_start_km||0),
       Number(body.estimated_arrival_offset_minutes||0),
       body.pickup_enabled!==false,body.dropoff_enabled!==false,body.is_active!==false,body.notes?.trim()||null]);
    await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,new_values)
      VALUES($1,'ADD_STOP','ROUTE',$2,$3::jsonb)`,
      [actorId,routeId,JSON.stringify({stop_id:stop.id,sequence_number:sequence})]);
    await client.query('COMMIT');
    return link.rows[0];
  }catch(err){await client.query('ROLLBACK');throw err;}finally{client.release();}
}

async function updateStop(routeId,stopId,body,actorId){
  await getRoute(routeId);
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const link=await client.query('SELECT * FROM route_stops WHERE route_id=$1 AND stop_id=$2 LIMIT 1',[routeId,stopId]);
    if(!link.rowCount)throw notFound('Stop is not assigned to this route.');
    await client.query(`
      UPDATE stops SET stop_name=COALESCE($1,stop_name),stop_code=COALESCE($2,stop_code),
        address=COALESCE($3,address),latitude=COALESCE($4,latitude),longitude=COALESCE($5,longitude),
        notes=COALESCE($6,notes),is_active=COALESCE($7,is_active),updated_at=NOW()
      WHERE id=$8`,
      [body.stop_name?.trim(),body.stop_code?.trim()||null,body.address?.trim()||null,
       body.latitude!==undefined?Number(body.latitude):null,body.longitude!==undefined?Number(body.longitude):null,
       body.notes?.trim()||null,body.stop_active,stopId]);
    await client.query(`
      UPDATE route_stops SET
        distance_from_start_km=COALESCE($1,distance_from_start_km),
        estimated_arrival_offset_minutes=COALESCE($2,estimated_arrival_offset_minutes),
        pickup_enabled=COALESCE($3,pickup_enabled),dropoff_enabled=COALESCE($4,dropoff_enabled),
        is_active=COALESCE($5,is_active),notes=COALESCE($6,notes),updated_at=NOW()
      WHERE route_id=$7 AND stop_id=$8`,
      [body.distance_from_start_km!==undefined?Number(body.distance_from_start_km):null,
       body.estimated_arrival_offset_minutes!==undefined?Number(body.estimated_arrival_offset_minutes):null,
       body.pickup_enabled,body.dropoff_enabled,body.is_active,body.notes?.trim()||null,routeId,stopId]);
    await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,new_values)
      VALUES($1,'UPDATE_STOP','ROUTE',$2,$3::jsonb)`,
      [actorId,routeId,JSON.stringify(body)]);
    await client.query('COMMIT');
  }catch(err){await client.query('ROLLBACK');throw err;}finally{client.release();}
  return getRoute(routeId);
}

async function removeStop(routeId,stopId,actorId){
  await getRoute(routeId);
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const link=await client.query('SELECT stop_sequence FROM route_stops WHERE route_id=$1 AND stop_id=$2 LIMIT 1',[routeId,stopId]);
    if(!link.rowCount)throw notFound('Stop is not assigned to this route.');
    const sequence=link.rows[0].stop_sequence;
    await client.query('DELETE FROM route_stops WHERE route_id=$1 AND stop_id=$2',[routeId,stopId]);
    await client.query('UPDATE route_stops SET stop_sequence=stop_sequence+1000,updated_at=NOW() WHERE route_id=$1 AND stop_sequence>$2',[routeId,sequence]);
    await client.query('UPDATE route_stops SET stop_sequence=stop_sequence-1001,updated_at=NOW() WHERE route_id=$1 AND stop_sequence>1000',[routeId]);
    await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,old_values)
      VALUES($1,'REMOVE_STOP','ROUTE',$2,$3::jsonb)`,
      [actorId,routeId,JSON.stringify({stop_id:stopId})]);
    await client.query('COMMIT');
  }catch(err){await client.query('ROLLBACK');throw err;}finally{client.release();}
  return getRoute(routeId);
}

async function reorderStops(routeId,orderedStopIds,actorId){
  await getRoute(routeId);
  if(!Array.isArray(orderedStopIds)||!orderedStopIds.length)throw httpError(400,'Provide an ordered stop ID list.');
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    await client.query('UPDATE route_stops SET stop_sequence=stop_sequence+10000,updated_at=NOW() WHERE route_id=$1',[routeId]);
    for(let i=0;i<orderedStopIds.length;i++){
      const result=await client.query('UPDATE route_stops SET stop_sequence=$1,updated_at=NOW() WHERE route_id=$2 AND stop_id=$3 RETURNING id',[i+1,routeId,orderedStopIds[i]]);
      if(!result.rowCount)throw httpError(400,'Every ordered stop must belong to this route.');
    }
    await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,new_values)
      VALUES($1,'REORDER_STOPS','ROUTE',$2,$3::jsonb)`,
      [actorId,routeId,JSON.stringify({stop_ids:orderedStopIds})]);
    await client.query('COMMIT');
  }catch(err){await client.query('ROLLBACK');throw err;}finally{client.release();}
  return getRoute(routeId);
}

async function calculateRoute(body){
  const apiKey=(process.env.GOOGLE_MAPS_API_KEY||'').trim();
  if(!apiKey)return {configured:false,warning:'Google Maps routing is not configured. Manual distance and duration may be saved.',distance_km:null,estimated_duration_minutes:null,polyline:null};
  const origin=body.origin||body.starting_point;
  const destination=body.destination;
  const waypoints=Array.isArray(body.waypoints)?body.waypoints:[];
  const params=new URLSearchParams({origin,destination,key:apiKey,mode:'driving',alternatives:'false'});
  if(waypoints.length)params.set('waypoints',waypoints.join('|'));
  let response;
  try{response=await fetch(`https://maps.googleapis.com/maps/api/directions/json?${params.toString()}`);}
  catch(error){return {configured:true,warning:'Routing service is unavailable. Manual values may be saved.',distance_km:null,estimated_duration_minutes:null,polyline:null};}
  const data=await response.json();
  if(data.status!=='OK'||!data.routes?.[0])return {configured:true,warning:`Route calculation unavailable (${data.status||'UNKNOWN'}).`,distance_km:null,estimated_duration_minutes:null,polyline:null};
  const legs=data.routes[0].legs||[];
  const distanceMeters=legs.reduce((sum,leg)=>sum+(leg.distance?.value||0),0);
  const durationSeconds=legs.reduce((sum,leg)=>sum+(leg.duration?.value||0),0);
  return {configured:true,warning:null,distance_km:Number((distanceMeters/1000).toFixed(2)),estimated_duration_minutes:Math.ceil(durationSeconds/60),polyline:data.routes[0].overview_polyline?.points||null};
}

async function getMap(id){
  const route=await getRoute(id);
  return {route:{id:route.id,route_name:route.route_name,route_code:route.route_code,starting_point:route.starting_point,destination:route.destination,route_geometry:route.route_geometry,status:route.status},stops:route.stops};
}

module.exports={createRoute,listRoutes,getRoute,updateRoute,changeRouteStatus,archiveRoute,getStats,addStop,updateStop,removeStop,reorderStops,calculateRoute,getMap};
