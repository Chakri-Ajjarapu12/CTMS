const ROUTE_TYPES=['REGULAR','EXPRESS','SPECIAL','EVENT','OTHER'];
const ROUTE_STATUSES=['ACTIVE','INACTIVE','ARCHIVED'];

function error(statusCode,message,errors=[]){const err=new Error(message);err.statusCode=statusCode;err.errors=errors;return err;}
function validDateOffset(value){return value===undefined||value===null||(!Number.isNaN(Number(value))&&Number(value)>=0);}
function validateRoutePayload(body,{partial=false}={}){
  const errors=[];
  const required=(value)=>typeof value==='string'&&value.trim().length>0;
  if(!partial){
    if(!required(body.route_name))errors.push({field:'route_name',message:'Route name is required.'});
    if(!required(body.route_code))errors.push({field:'route_code',message:'Route code is required.'});
    if(!required(body.starting_point))errors.push({field:'starting_point',message:'Starting location is required.'});
    if(!required(body.destination))errors.push({field:'destination',message:'Destination is required.'});
  }
  if(body.route_name!==undefined&&!required(body.route_name))errors.push({field:'route_name',message:'Route name cannot be blank.'});
  if(body.route_code!==undefined&&!required(body.route_code))errors.push({field:'route_code',message:'Route code cannot be blank.'});
  if(body.starting_point!==undefined&&!required(body.starting_point))errors.push({field:'starting_point',message:'Starting location cannot be blank.'});
  if(body.destination!==undefined&&!required(body.destination))errors.push({field:'destination',message:'Destination cannot be blank.'});
  if(body.route_type!==undefined&&!ROUTE_TYPES.includes(body.route_type))errors.push({field:'route_type',message:'Select a valid route type.'});
  if(body.status!==undefined&&!ROUTE_STATUSES.includes(body.status))errors.push({field:'status',message:'Select a valid route status.'});
  if(body.distance_km!==undefined&&body.distance_km!==null&&body.distance_km!==''&&(Number.isNaN(Number(body.distance_km))||Number(body.distance_km)<0))errors.push({field:'distance_km',message:'Distance must be zero or a positive number.'});
  if(body.estimated_duration_minutes!==undefined&&body.estimated_duration_minutes!==null&&body.estimated_duration_minutes!==''&&(Number.isNaN(Number(body.estimated_duration_minutes))||Number(body.estimated_duration_minutes)<=0))errors.push({field:'estimated_duration_minutes',message:'Duration must be a positive number.'});
  if(errors.length)throw error(400,'Please correct the route information.',errors);
}
function validateStopPayload(body,{partial=false}={}){
  const errors=[];
  if(!partial&&!body.stop_name?.trim())errors.push({field:'stop_name',message:'Stop name is required.'});
  const latitude=Number(body.latitude),longitude=Number(body.longitude);
  if(body.latitude!==undefined&&(Number.isNaN(latitude)||latitude<-90||latitude>90))errors.push({field:'latitude',message:'Latitude must be between -90 and 90.'});
  if(body.longitude!==undefined&&(Number.isNaN(longitude)||longitude<-180||longitude>180))errors.push({field:'longitude',message:'Longitude must be between -180 and 180.'});
  if(!partial&&(body.latitude===undefined||body.longitude===undefined))errors.push({field:'coordinates',message:'Latitude and longitude are required.'});
  if(body.sequence_number!==undefined&&(Number.isNaN(Number(body.sequence_number))||Number(body.sequence_number)<1||!Number.isInteger(Number(body.sequence_number))))errors.push({field:'sequence_number',message:'Sequence number must be a positive whole number.'});
  if(!validDateOffset(body.estimated_arrival_offset_minutes))errors.push({field:'estimated_arrival_offset_minutes',message:'Estimated offset must be zero or positive.'});
  if(errors.length)throw error(400,'Please correct the stop information.',errors);
}
module.exports={ROUTE_TYPES,ROUTE_STATUSES,validateRoutePayload,validateStopPayload};
