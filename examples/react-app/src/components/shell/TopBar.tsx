import { me } from "../../data";
import { Avatar } from "../ui/Avatar";
import { SearchField } from "./SearchField";

export function TopBar() {
  return (
    <header className="topbar">
      <SearchField />
      <div className="topbar-end">
        <a className="topbar-link" href="#/inbox">
          Inbox
        </a>
        <a className="topbar-user" href="#/settings/profile" aria-label={`${me.name}, your profile settings`}>
          <Avatar name={me.name} size={28} label={me.name} />
          <span className="topbar-name">{me.name}</span>
        </a>
      </div>
    </header>
  );
}
