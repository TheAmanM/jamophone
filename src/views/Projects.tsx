import { useState } from 'react'
import { Copy, Download, Ellipsis, Pencil, Play, Plus, Search, Settings, Trash2 } from 'lucide-react'
import { useApp } from '../app-state'
import type { Project } from '../model'
import { Illustration } from '../components/Illustration'
import { IconButton, Mark, Menu, OpenFileButton, Pattern, Segmented } from '../components/ui'

function edited(at?: number) {
  if (!at) return 'Sample project'
  const minutes = Math.floor((Date.now() - at) / 60000), hours = Math.floor(minutes / 60)
  return minutes < 1 ? 'Edited just now' : hours < 1 ? `Edited ${minutes} min ago` : `Edited ${hours} hr ago`
}

export function Projects() {
  const { projects, project, openProject, openExample, newProject, go, openDialog, saveStatus } = useApp()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'recent' | 'name'>('recent')
  const found = projects.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))
  const shown = found.toSorted((a, b) => {
    const recent = (b.editedAt ?? 0) - (a.editedAt ?? 0)
    return (sort === 'recent' && recent) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  })

  return (
    <div className="projects">
      <header className="topbar">
        <button type="button" className="brand" onClick={() => go('welcome')} aria-label="Jamophone, welcome screen"><Mark size={30} /><span>Jamophone</span></button>
        <div className="topbar-end">
          <IconButton icon={Settings} label="Settings" onClick={() => openDialog('settings')} />
          <OpenFileButton />
          <button type="button" className="btn primary" onClick={newProject}><Plus size={17} aria-hidden />New project</button>
        </div>
      </header>
      <main>
        <div className="projects-head">
          <h1>Projects</h1>
          <label className="search"><Search size={16} aria-hidden /><input type="search" placeholder="Find a project" aria-label="Find a project" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
          <Segmented label="Sort projects" value={sort} onChange={setSort} options={[{ value: 'recent', label: 'Recent' }, { value: 'name', label: 'Name' }]} />
        </div>
        <p className="lasting">
          <span role="status">{saveStatus}</span>
          {!!projects.length && <button type="button" className="text-btn" onClick={() => openProject(project.id)}>Continue “{project.name}”</button>}
        </p>
        {!projects.length ? (
          <div className="empty"><Illustration id="marimba" size={96} color="#ff9322" /><h2>No projects yet</h2>
            <div className="empty-actions"><button type="button" className="btn primary" onClick={newProject}><Plus size={17} aria-hidden />New project</button><button type="button" className="btn" onClick={openExample}>Explore a sample project</button></div></div>
        ) : shown.length ? <ul className="tiles">{shown.map((p) => <Tile key={p.id} p={p} open={() => openProject(p.id)} />)}</ul> : (
          <div className="empty"><Illustration id="maracas" size={88} color="#ffcf25" /><h2>No projects called “{query}”</h2><button type="button" className="btn" onClick={() => setQuery('')}>Clear search</button></div>
        )}
      </main>
    </div>
  )
}

function Tile({ p, open }: { p: Project; open: () => void }) {
  const { openDialog, duplicateProject } = useApp()
  return (
    <li className="tile">
      <button type="button" className="tile-open" onClick={open} aria-label={`Open ${p.name}`}>
        <span className="tile-pattern" style={{ ['--bars' as string]: p.bars }}>{p.layers.length ? <Pattern layers={p.layers} bars={p.bars} maxRow={11} /> : <em>Empty project</em>}</span>
      </button>
      <div className="tile-foot">
        <div><h2>{p.name}</h2><p>{edited(p.editedAt)}</p></div>
        <span className="tile-players">
          {p.layers.slice(0, 5).map((l) => <Illustration key={l.id} id={l.instrument} size={24} color={l.color} />)}
          {p.layers.length > 5 && <small>+{p.layers.length - 5}</small>}
        </span>
        <Menu label={`Options for ${p.name}`} items={[
          { label: 'Open', icon: Play, onSelect: open },
          { label: 'Rename', icon: Pencil, onSelect: () => openDialog('rename', p.id) },
          { label: 'Duplicate', icon: Copy, onSelect: () => duplicateProject(p.id) },
          { label: 'Export', icon: Download, onSelect: () => openDialog('export', p.id) },
          'line',
          { label: 'Delete', icon: Trash2, danger: true, onSelect: () => openDialog('delete', p.id) },
        ]}><Ellipsis size={18} aria-hidden /></Menu>
      </div>
    </li>
  )
}
