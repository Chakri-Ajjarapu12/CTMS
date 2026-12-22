import DataTable from '../common/DataTable';
function formatDate(value){return value?new Date(`${value}T00:00:00`).toLocaleDateString(): '—';}
export default function DriverTripHistory({trips=[]}) {
  const columns=[
    {key:'trip_date',label:'Date',render:(row)=>formatDate(row.trip_date)},
    {key:'route_name',label:'Route'},
    {key:'vehicle_name',label:'Vehicle',render:(row)=>row.vehicle_name||row.registration_number||'—'},
    {key:'scheduled_start_time',label:'Start',render:(row)=>row.scheduled_start_time||'—'},
    {key:'trip_status',label:'Status'},
  ];
  return <DataTable columns={columns} rows={trips} rowKey="id" caption="Driver trips" emptyTitle="No trip history" emptyDescription="This driver has no recorded trips."/>;
}
