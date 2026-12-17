import "./admin.css";

export default function AdminThemeLayout({ children }: { children: React.ReactNode }) {
  return <div className="admin-theme">{children}</div>;
}