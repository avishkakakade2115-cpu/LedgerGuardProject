
import CompanyDashboard from "./pages/CompanyDashboard";

function App() {
  return (
    <CompanyDashboard
      onLogout={() => {
        window.location.reload();
      }}
      previewMode={true}
    />
  );
}

export default App;
