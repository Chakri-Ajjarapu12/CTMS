export default function VehicleFilters({ search, vehicleType, status, onSearch, onVehicleType, onStatus }) {
  return (
    <div className="ctms-vehicle-filters">
      <input aria-label="Search vehicles" placeholder="Search registration or name..." value={search} onChange={(event) => onSearch(event.target.value)} />
      <select aria-label="Vehicle type" value={vehicleType} onChange={(event) => onVehicleType(event.target.value)}>
        <option value="">All vehicle types</option><option>BUS</option><option>MINI_BUS</option><option>CAR</option><option>VAN</option><option>OTHER</option>
      </select>
      <select aria-label="Vehicle status" value={status} onChange={(event) => onStatus(event.target.value)}>
        <option value="">All statuses</option><option>AVAILABLE</option><option>ON_TRIP</option><option>MAINTENANCE</option><option>INACTIVE</option>
      </select>
    </div>
  );
}
