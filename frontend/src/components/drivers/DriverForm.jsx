import { useState } from 'react';
import Button from '../ui/Button';

const EMPTY = {
  full_name:'', email:'', phone:'', address:'', profile_image_url:'',
  employee_id:'', department:'', joining_date:'', experience_years:'0',
  employment_status:'ACTIVE', license_number:'', license_expiry_date:'',
  license_verification_status:'PENDING_VERIFICATION',
  emergency_contact_name:'', emergency_contact_phone:'', remarks:'',
};

export default function DriverForm({ initialValues, onSubmit, submitLabel='Save Driver', onCancel }) {
  const [values,setValues]=useState({...EMPTY,...(initialValues||{})});
  const [errors,setErrors]=useState({});
  const [submitting,setSubmitting]=useState(false);
  const change=(event)=>{const {name,value}=event.target;setValues((current)=>({...current,[name]:value}));setErrors((current)=>({...current,[name]:undefined}));};
  const validate=()=>{
    const next={};
    if(!values.full_name?.trim()) next.full_name='Full name is required.';
    if(!values.email?.trim()) next.email='Email is required.';
    if(!values.employee_id?.trim()) next.employee_id='Employee ID is required.';
    if(!values.license_number?.trim()) next.license_number='License number is required.';
    if(!values.license_expiry_date) next.license_expiry_date='License expiry date is required.';
    if(values.phone && !/^[+]?[\d\s()-]{7,20}$/.test(values.phone)) next.phone='Enter a valid phone number.';
    if(values.experience_years !== '' && (Number(values.experience_years)<0 || !Number.isFinite(Number(values.experience_years)))) next.experience_years='Experience cannot be negative.';
    setErrors(next);
    return Object.keys(next).length===0;
  };
  const submit=async(event)=>{
    event.preventDefault();
    if(submitting||!validate()) return;
    setSubmitting(true);
    try {await onSubmit({...values,experience_years:Number(values.experience_years||0),joining_date:values.joining_date||null,license_expiry_date:values.license_expiry_date||null,phone:values.phone||null,address:values.address||null});}
    finally {setSubmitting(false);}
  };
  const fieldError=(name)=>errors[name]?<span className="ctms-form-error">{errors[name]}</span>:null;
  return <form className="ctms-driver-form" onSubmit={submit}>
    <h2>Personal Information</h2>
    <div className="ctms-form-grid">
      <label>Full Name *<input name="full_name" value={values.full_name||''} onChange={change}/>{fieldError('full_name')}</label>
      <label>Email *<input name="email" type="email" value={values.email||''} onChange={change}/>{fieldError('email')}</label>
      <label>Phone Number<input name="phone" value={values.phone||''} onChange={change}/>{fieldError('phone')}</label>
      <label>Profile Photo URL<input name="profile_image_url" value={values.profile_image_url||values.profile_image||''} onChange={change}/></label>
    </div>
    <label>Address<textarea name="address" rows="3" value={values.address||''} onChange={change}/></label>
    <h2>Employment Information</h2>
    <div className="ctms-form-grid">
      <label>Employee ID *<input name="employee_id" value={values.employee_id||''} onChange={change}/>{fieldError('employee_id')}</label>
      <label>Department<input name="department" value={values.department||''} onChange={change}/></label>
      <label>Joining Date<input name="joining_date" type="date" value={values.joining_date||''} onChange={change}/></label>
      <label>Experience in Years<input name="experience_years" type="number" min="0" step="0.1" value={values.experience_years||0} onChange={change}/>{fieldError('experience_years')}</label>
      <label>Employment Status<select name="employment_status" value={values.employment_status||'ACTIVE'} onChange={change}><option>ACTIVE</option><option>INACTIVE</option><option>SUSPENDED</option><option>ON_LEAVE</option></select></label>
    </div>
    <h2>License Information</h2>
    <div className="ctms-form-grid">
      <label>License Number *<input name="license_number" value={values.license_number||''} onChange={change}/>{fieldError('license_number')}</label>
      <label>License Expiry Date *<input name="license_expiry_date" type="date" value={values.license_expiry_date||''} onChange={change}/>{fieldError('license_expiry_date')}</label>
      <label>License Verification Status<select name="license_verification_status" value={values.license_verification_status||'PENDING_VERIFICATION'} onChange={change}><option>PENDING_VERIFICATION</option><option>VERIFIED</option><option>VALID</option><option>EXPIRING_SOON</option><option>EXPIRED</option></select></label>
    </div>
    <h2>Emergency Contact</h2>
    <div className="ctms-form-grid">
      <label>Emergency Contact Name<input name="emergency_contact_name" value={values.emergency_contact_name||''} onChange={change}/></label>
      <label>Emergency Contact Number<input name="emergency_contact_phone" value={values.emergency_contact_phone||''} onChange={change}/></label>
    </div>
    <label>Remarks<textarea name="remarks" rows="3" value={values.remarks||''} onChange={change}/></label>
    <div className="ctms-form-actions">{onCancel&&<Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>}<Button type="submit" disabled={submitting}>{submitting?'Saving...':submitLabel}</Button></div>
  </form>;
}
