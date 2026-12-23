/**
 * Settings: a sidebar of topics, grouped, and the chosen topic beside it. Each topic has its
 * own URL (/settings/playbooks), so other pages can link straight to it. The filter box
 * narrows the sidebar by topic name or by the settings inside it ("timezone", "fee"…).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, NavLink, useLocation, useNavigate, useParams } from 'react-router';
import { CoachPromptsSection } from '../components/CoachPromptsSettings';
import { DangerZoneSection } from '../components/DangerZone';
import { DayChecklistSection } from '../components/DayChecklistSettings';
import { DriveSyncSection } from '../components/DriveSync';
import { GradeManager, NamedListManager } from '../components/ListManagers';
import { PlaybooksSection } from '../components/PlaybooksSettings';
import { BackupSection, ContractSpecsManager, GeneralSettings, StorageStatus } from '../components/SettingsSections';
import { StatsDisplaySection } from '../components/StatsDisplaySettings';
import TagManager from '../components/TagManager';

interface Topic {
  id: string;
  label: string;
  /** Other words to find it by in the filter box. */
  keywords: string;
  render: () => ReactNode;
}

const GROUPS: { label: string; topics: Topic[] }[] = [
  {
    label: 'Trading',
    topics: [
      { id: 'general', label: 'General', keywords: 'timezone time zone fee commission', render: () => <GeneralSettings /> },
      { id: 'contracts', label: 'Contracts', keywords: 'point value tick size product root instrument', render: () => <ContractSpecsManager /> },
      {
        id: 'expense-categories',
        label: 'Expense categories',
        keywords: 'expenses costs subscriptions fees education categories',
        render: () => (
          <NamedListManager
            table="expenseCategories"
            title="Expense categories"
            help="Categories for the Expenses page, e.g. Subscriptions, Market data, Education. Archived ones are hidden when adding an expense; expenses that have one keep it."
          />
        ),
      },
    ],
  },
  {
    label: 'Journal',
    topics: [
      { id: 'playbooks', label: 'Playbooks', keywords: 'setup checklist description strategy', render: () => <PlaybooksSection /> },
      { id: 'grades', label: 'Grades', keywords: 'grade scale a+', render: () => <GradeManager /> },
      {
        id: 'levels',
        label: 'Level names',
        keywords: 'key levels pdh vwap poc',
        render: () => <NamedListManager table="levelNames" title="Level names" help='Names of the key levels you trade at, e.g. "PDH", "VWAP", "ONL". Pick them on a trade to say which level(s) it was taken at.' />,
      },
      { id: 'tags', label: 'Tags', keywords: 'tag groups categories mistake emotion color merge', render: () => <TagManager /> },
      { id: 'day-checklist', label: 'Day checklist', keywords: 'routine pre-market review day', render: () => <DayChecklistSection /> },
    ],
  },
  {
    label: 'Stats',
    topics: [
      { id: 'trade-stats', label: 'Trade stats page', keywords: 'choose stats charts breakdowns show hide', render: () => <StatsDisplaySection /> },
      { id: 'coach-prompts', label: 'AI coach prompts', keywords: 'ai coach claude prompt export', render: () => <CoachPromptsSection /> },
    ],
  },
  {
    label: 'Data',
    topics: [
      {
        id: 'backup-sync',
        label: 'Backup & sync',
        keywords: 'google drive sync backup export import restore storage persistent',
        render: () => (
          <>
            <DriveSyncSection />
            <BackupSection />
            <StorageStatus />
          </>
        ),
      },
      { id: 'danger-zone', label: 'Danger zone', keywords: 'delete erase reset all data', render: () => <DangerZoneSection /> },
    ],
  },
];

const TOPICS = GROUPS.flatMap((g) => g.topics);

export default function SettingsPage() {
  const { topic: topicId } = useParams();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  // Start each topic at the top of the page.
  useEffect(() => {
    if (!hash) window.scrollTo({ top: 0 });
  }, [topicId]);

  if (!topicId) return <Navigate to="/settings/general" replace />;
  const topic = TOPICS.find((t) => t.id === topicId);
  if (!topic) return <Navigate to="/settings/general" replace />;

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (t: Topic) => words.every((w) => `${t.label} ${t.keywords}`.toLowerCase().includes(w));
  const groups = GROUPS.map((g) => ({ ...g, topics: g.topics.filter(matches) })).filter((g) => g.topics.length > 0);

  return (
    <div className="stack">
      <h1>Settings</h1>
      <div className="settings-layout">
        <aside className="settings-sidebar">
          <input
            type="search"
            className="settings-filter"
            value={query}
            placeholder="Find a setting…"
            aria-label="Find a setting"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              const first = groups[0]?.topics[0];
              if (e.key === 'Enter' && first) navigate(`/settings/${first.id}`);
            }}
          />
          <nav className="settings-nav" aria-label="Settings topics">
            {groups.map((g) => (
              <div key={g.label} className="settings-nav-group">
                <span className="settings-nav-heading">{g.label}</span>
                {g.topics.map((t) => (
                  <NavLink key={t.id} to={`/settings/${t.id}`}>
                    {t.label}
                  </NavLink>
                ))}
              </div>
            ))}
            {groups.length === 0 && <p className="muted small">No setting matches “{query}”.</p>}
          </nav>
        </aside>
        <div className="stack settings-main">{topic.render()}</div>
      </div>
    </div>
  );
}
