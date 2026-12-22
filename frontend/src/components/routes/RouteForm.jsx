import {useState} from 'react';
import Button from '../ui/Button';

const EMPTY={route_name:'',route_code:'',starting_point:'',destination:'',description:'',route_type:'REGULAR',status:'ACTIVE',distance_km:'',estimated_duration_minutes:'',route_geometry:''};
export default function RouteForm({initialValues,onSubmit,onCancel,submitLabel='Save Route'}){
 const [values,setValues]=useState({...EMPTY,...(initialValues||{})});
 const [errors,setErrors]=useState({});const [submitting,setSubmitting]=useState(false);
 const change=(event)=>{const{name,value}=event.target;setValues((current)=>({...current,[name]:value}));setErrors((current)=>({...current,[name]:undefined}));};
 const validate=()=>{const next={};if(!values.route_name?.trim())next.route_name='Route name is required.';if(!values.route_code?.trim())next.route_code='Route code is required.';if(!values.starting_point?.trim())next.starting_point='Starting location is required.';if(!values.destination?.trim())next.destination='Destination is required.';setErrors(next);return !Object.keys(next).length;};
 const submit=async(event)=>{event.preventDefault();if(submitting||!validate())return;setSubmitting(true);try{await onSubmit({...values,distance_km:values.distance_km===''?null:Number(values.distance_km),estimated_duration_minutes:values.estimated_duration_minutes===''?null:Number(values.estimated_duration_minutes)});}finally{setSubmitting(false);}};
 const field=(name)=>(errors[name]?<span className="ctms-form-error">{errors[name]}</span>:null);
 return <form className="ctms-route-form" onSubmit={submit}>
  <div className="ctms-form-grid">
   <label>Route Name *<input name="route_name" value={values.route_name||''} onChange={change}/>{field('route_name')}</label>
   <label>Route Code *<input name="route_code" value={values.route_code||''} onChange={change}/>{field('route_code')}</label>
   <label>Starting Location *<input name="starting_point" value={values.starting_point||''} onChange={change}/>{field('starting_point')}</label>
   <label>Destination *<input name="destination" value={values.destination||''} onChange={change}/>{field('destination')}</label>
   <label>Route Type<select name="route_type" value={values.route_type||'REGULAR'} onChange={change}><option>REGULAR</option><option>EXPRESS</option><option>SPECIAL</option><option>EVENT</option><option>OTHER</option></select></label>
   <label>Route Status<select name="status" value={values.status||'ACTIVE'} onChange={change}><option>ACTIVE</option><option>INACTIVE</option><option>ARCHIVED</option></select></label>
   <label>Total Distance (km)<input name="distance_km" type="number" min="0" step="0.01" value={values.distance_km||''} onChange={change}/></label>
   <label>Estimated Duration (minutes)<input name="estimated_duration_minutes" type="number" min="1" value={values.estimated_duration_minutes||''} onChange={change}/></label>
  </div>
  <label>Description<textarea name="description" rows="4" value={values.description||''} onChange={change}/></label>
  <div className="ctms-form-actions">{onCancel&&<Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>}<Button type="submit" disabled={submitting}>{submitting?'Saving...':submitLabel}</Button></div>
 </form>;
}
