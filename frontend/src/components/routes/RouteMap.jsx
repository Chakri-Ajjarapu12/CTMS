const mapKey=import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

export default function RouteMap({route,stops=[]}){
  const points=[route?.starting_point,route?.destination,...stops.map((stop)=>stop.address||`${stop.latitude},${stop.longitude}`)].filter(Boolean);
  const query=encodeURIComponent(points.join(' '));
  const src=mapKey
    ? `https://www.google.com/maps/embed/v1/view?key=${encodeURIComponent(mapKey)}&center=${encodeURIComponent(`${stops[0]?.latitude||route?.latitude||'17.6868'},${stops[0]?.longitude||route?.longitude||'83.2185'}`)}&zoom=12`
    : `https://maps.google.com/maps?q=${query}&z=12&output=embed`;
  return <div className="ctms-route-map"><iframe title="Route map" src={src} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen/> {!mapKey&&<p className="ctms-map-warning">Google Maps API key is not configured for interactive controls. Set VITE_GOOGLE_MAPS_API_KEY and restrict it to the frontend domain.</p>}</div>;
}
