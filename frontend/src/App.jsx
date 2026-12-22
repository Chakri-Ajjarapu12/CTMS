import AppRoutes from './routes/AppRoutes';
import PwaUpdateBanner from './components/common/PwaUpdateBanner';

export function App() {
  return (
    <>
      <AppRoutes />
      <PwaUpdateBanner />
    </>
  );
}

export default App;
