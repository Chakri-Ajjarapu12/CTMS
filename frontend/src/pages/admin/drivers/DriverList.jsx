import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmationDialog from '../../../components/common/ConfirmationDialog';
import DriverStats from '../../../components/drivers/DriverStats';
import DriverAlertPanel from '../../../components/drivers/DriverAlertPanel';
import DriverTable from '../../../components/drivers/DriverTable';
import { getDrivers,getDriverStats,getDriverAlerts,changeDriverStatus,deactivateDriver } from '../../../services/driverService';
import '../../../components/drivers/drivers.css';

export default function DriverList() {
  const [search,setSearch]=useState('');
  const [employmentStatus,setEmploymentStatus]=useState('');
  const [availability,setAvailability]=useState('');
  const [licenseStatus,setLicenseStatus]=useState('');
  const [page,setPage]=useState(1);
  const [result,setResult]=useState(null);
  const [stats,setStats]=useState(null);
  const [alerts,setAlerts]=useState(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [statusDriver,setStatusDriver]=useState(null);
  const [statusValue,setStatusValue]=useState('ACTIVE');
  const [deactivateTarget,setDeactivateTarget]=useState(null);
  const [processing,setProcessing]=useState(false);
  const load=useCallback(async()=>{setLoading(true);setError('');try{const [drivers,driverStats,driverAlerts]=await Promise.all([getDrivers({search,employment_status:employmentStatus,availability,license_status:licenseStatus,page,limit:10}),getDriverStats(30),getDriverAlerts(30)]);setResult(drivers);setStats(driverStats);setAlerts(driverAlerts.alerts);}catch(err){setError(err.message);}finally{setLoading(false);}},[search,employmentStatus,availability,licenseStatus,page]);
  useEffect(()=>{const timer=window.setTimeout(load,250);return()=>window.clearTimeout(timer);},[load]);
  const updateStatus=async()=>{setProcessing(true);try{await changeDriverStatus(statusDriver.id,statusValue);setNotice('Driver status updated successfully.');setStatusDriver(null);await load();}catch(err){setError(err.message);}finally{setProcessing(false);}};
  const deactivate=async()=>{setProcessing(true);try{await deactivateDriver(deactivateTarget.id);setNotice('Driver deactivated safely.');setDeactivateTarget(null);await load();}catch(err){setError(err.message);}finally{setProcessing(false);}};
  return <DashboardLayout><section className="ctms-drivers-page">
    <div className="ctms-page-heading"><div><h1>Driver Management</h1><p>Manage accounts, licenses, employment status and assignments.</p></div><Button to="/admin/drivers/add"><Plus size={17}/>Add Driver</Button></div>
    {notice&&<div className="ctms-success-notice" role="status">{notice}<button type="button" onClick={()=>setNotice('')}>×</button></div>}
    {error&&<ErrorState message={error} onRetry={load}/>}
    {loading?<LoadingSpinner label="Loading drivers..."/>:<>
      <DriverStats stats={stats}/><DriverAlertPanel alerts={alerts}/>
      <div className="ctms-driver-panel">
        <div className="ctms-driver-filters">
          <input aria-label="Search drivers" placeholder="Search name, employee ID, email or license..." value={search} onChange={(event)=>{setSearch(event.target.value);setPage(1);}}/>
          <select value={employmentStatus} onChange={(event)=>{setEmploymentStatus(event.target.value);setPage(1);}} aria-label="Employment status"><option value="">All employment statuses</option><option>ACTIVE</option><option>INACTIVE</option><option>SUSPENDED</option><option>ON_LEAVE</option></select>
          <select value={availability} onChange={(event)=>{setAvailability(event.target.value);setPage(1);}} aria-label="Availability"><option value="">All availability</option><option>AVAILABLE</option><option>UNAVAILABLE</option><option>ON_TRIP</option></select>
          <select value={licenseStatus} onChange={(event)=>{setLicenseStatus(event.target.value);setPage(1);}} aria-label="License status"><option value="">All license statuses</option><option value="VALID">VALID</option><option value="EXPIRING_SOON">EXPIRING SOON</option><option value="EXPIRED">EXPIRED</option><option value="PENDING_VERIFICATION">PENDING VERIFICATION</option></select>
        </div>
        <DriverTable drivers={result?.items||[]} onStatus={(driver)=>{setStatusDriver(driver);setStatusValue(driver.employment_status);}} onDeactivate={setDeactivateTarget}/>
        {result?.pagination&&result.pagination.total_pages>1&&<div className="ctms-pagination"><Button variant="outline" size="sm" disabled={page===1} onClick={()=>setPage((current)=>current-1)}>Previous</Button><span>Page {page} of {result.pagination.total_pages}</span><Button variant="outline" size="sm" disabled={page>=result.pagination.total_pages} onClick={()=>setPage((current)=>current+1)}>Next</Button></div>}
      </div>
    </>}
    <ConfirmationDialog open={Boolean(statusDriver)} title="Change Employment Status" message="This status controls whether the driver can receive assignments." confirmLabel="Update Status" isProcessing={processing} onCancel={()=>setStatusDriver(null)} onConfirm={updateStatus}><div className="ctms-status-dialog-select"><select value={statusValue} onChange={(event)=>setStatusValue(event.target.value)}><option>ACTIVE</option><option>INACTIVE</option><option>SUSPENDED</option><option>ON_LEAVE</option></select></div></ConfirmationDialog>
    <ConfirmationDialog open={Boolean(deactivateTarget)} title="Deactivate Driver" message={`Deactivate ${deactivateTarget?.full_name||'this driver'}? Existing trip history will be preserved.`} confirmLabel="Deactivate" confirmVariant="danger" isProcessing={processing} onCancel={()=>setDeactivateTarget(null)} onConfirm={deactivate}/>
  </section></DashboardLayout>;
}
