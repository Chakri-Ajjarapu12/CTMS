import {useCallback,useEffect,useState}from'react';
import{Plus,Eye,Pencil,MapPin,Archive}from'lucide-react';
import{Link}from'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmationDialog from '../../../components/common/ConfirmationDialog';
import DataTable from '../../../components/common/DataTable';
import RouteStats from '../../../components/routes/RouteStats';
import RouteStatusBadge from '../../../components/routes/RouteStatusBadge';
import{getRoutes,getRouteStats,archiveRoute}from '../../../services/routeService';
import '../../../components/routes/routes.css';

export default function RouteList(){
 const[search,setSearch]=useState(''),[status,setStatus]=useState(''),[routeType,setRouteType]=useState(''),[page,setPage]=useState(1),[result,setResult]=useState(null),[stats,setStats]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[archiveTarget,setArchiveTarget]=useState(null),[notice,setNotice]=useState('');
 const load=useCallback(async()=>{setLoading(true);setError('');try{const[routesData,statsData]=await Promise.all([getRoutes({search,status,route_type:routeType,page,limit:10}),getRouteStats()]);setResult(routesData);setStats(statsData);}catch(err){setError(err.message);}finally{setLoading(false);} },[search,status,routeType,page]);
 useEffect(()=>{const timer=window.setTimeout(load,250);return()=>window.clearTimeout(timer);},[load]);
 const archive=async()=>{try{await archiveRoute(archiveTarget.id);setArchiveTarget(null);setNotice('Route archived successfully.');await load();}catch(err){setError(err.message);}};
 const columns=[
  {key:'route_name',label:'Route Name',render:(row)=><strong>{row.route_name}</strong>},
  {key:'route_code',label:'Route Code'},
  {key:'starting_point',label:'Starting Point'},
  {key:'destination',label:'Destination'},
  {key:'stop_count',label:'Stops',render:(row)=>row.stop_count||0},
  {key:'distance',label:'Distance',render:(row)=>row.distance_km?`${row.distance_km} km`:'—'},
  {key:'duration',label:'Duration',render:(row)=>row.estimated_duration_minutes?`${row.estimated_duration_minutes} min`:'—'},
  {key:'status',label:'Status',render:(row)=><RouteStatusBadge status={row.status}/>},
  {key:'actions',label:'Actions',render:(row)=><div className="ctms-table-actions"><Link to={`/admin/routes/${row.id}`} title="View"><Eye size={16}/></Link><Link to={`/admin/routes/${row.id}/edit`} title="Edit"><Pencil size={16}/></Link><Link to={`/admin/routes/${row.id}/stops`} title="Stops"><MapPin size={16}/></Link><button type="button" title="Archive" onClick={()=>setArchiveTarget(row)}><Archive size={16}/></button></div>}
 ];
 return <DashboardLayout><section className="ctms-routes-page"><div className="ctms-page-heading"><div><h1>Route Management</h1><p>Create and maintain institutional transportation routes.</p></div><Button to="/admin/routes/add"><Plus size={17}/>Add Route</Button></div>{notice&&<div className="ctms-success-notice" role="status">{notice}<button type="button" onClick={()=>setNotice('')}>×</button></div>}{error&&<ErrorState message={error} onRetry={load}/>}<RouteStats stats={stats}/>{loading?<LoadingSpinner label="Loading routes..."/>:<div className="ctms-route-panel"><div className="ctms-route-filters"><input aria-label="Search routes" placeholder="Search route name or code..." value={search} onChange={(event)=>{setSearch(event.target.value);setPage(1);}}/><select value={status} onChange={(event)=>{setStatus(event.target.value);setPage(1);}}><option value="">All statuses</option><option>ACTIVE</option><option>INACTIVE</option><option>ARCHIVED</option></select><select value={routeType} onChange={(event)=>{setRouteType(event.target.value);setPage(1);}}><option value="">All route types</option><option>REGULAR</option><option>EXPRESS</option><option>SPECIAL</option><option>EVENT</option><option>OTHER</option></select></div><DataTable columns={columns} rows={result?.items||[]} rowKey="id" emptyTitle="No routes found" emptyDescription="Adjust filters or create a route."/> {result?.pagination&&result.pagination.total_pages>1&&<div className="ctms-pagination"><Button variant="outline" size="sm" disabled={page===1} onClick={()=>setPage((current)=>current-1)}>Previous</Button><span>Page {page} of {result.pagination.total_pages}</span><Button variant="outline" size="sm" disabled={page>=result.pagination.total_pages} onClick={()=>setPage((current)=>current+1)}>Next</Button></div>}</div>}<ConfirmationDialog open={Boolean(archiveTarget)} title="Archive Route" message={`Archive ${archiveTarget?.route_name||'this route'}? Existing schedules and trips will remain available for historical reporting.`} confirmLabel="Archive" confirmVariant="danger" onCancel={()=>setArchiveTarget(null)} onConfirm={archive}/></section></DashboardLayout>;
}
