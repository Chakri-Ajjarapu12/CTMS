const routeService=require('../services/routeService');
const {validateStopPayload}=require('../validators/routeValidator');
const {assertUuid}=require('../validators/transportValidator');

async function create(req,res,next){try{assertUuid(req.params.id,'route ID');validateStopPayload(req.body);const stop=await routeService.addStop(req.params.id,req.body,req.user.id);res.status(201).json({success:true,message:'Stop added to route.',data:{stop}});}catch(error){next(error);}}
async function update(req,res,next){try{assertUuid(req.params.id,'route ID');assertUuid(req.params.stopId,'stop ID');validateStopPayload(req.body,{partial:true});const route=await routeService.updateStop(req.params.id,req.params.stopId,req.body,req.user.id);res.status(200).json({success:true,message:'Route stop updated.',data:{route}});}catch(error){next(error);}}
async function remove(req,res,next){try{assertUuid(req.params.id,'route ID');assertUuid(req.params.stopId,'stop ID');const route=await routeService.removeStop(req.params.id,req.params.stopId,req.user.id);res.status(200).json({success:true,message:'Stop removed from route.',data:{route}});}catch(error){next(error);}}
async function reorder(req,res,next){try{assertUuid(req.params.id,'route ID');const route=await routeService.reorderStops(req.params.id,req.body.stop_ids,req.user.id);res.status(200).json({success:true,message:'Stop order updated.',data:{route}});}catch(error){next(error);}}
module.exports={create,update,remove,reorder};
