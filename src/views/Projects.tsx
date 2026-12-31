import { COLORS } from '../model'
import { useState } from 'react'
import { Copy, Download, Ellipsis, Pencil, Play, Plus, Search, Settings, Trash2 } from 'lucide-react'
import { useApp } from '../app-state'
import type { Project } from '../model'
import { Illustration } from '../components/Illustration'
import { IconButton, Mark, Menu, OpenFileButton, Pattern, Segmented } from '../components/ui'

function edited(at?: number) {
  if (!at) return 'Sample project'
  const minutes = Math.floor((Date.now() - at) / 60000),
    hours = Math.floor(minutes / 60)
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
    <div className="flex h-full flex-col">
      <header className="flex h-16 flex-none items-center gap-4 border-0 border-b border-solid border-border bg-background pr-4 pl-3 max-sm:h-auto max-sm:py-2">
        <button
          type="button"
          className="flex items-center gap-2 rounded-lg p-1.5 font-sans text-xl leading-none font-semibold hover:bg-accent"
          onClick={() => go('welcome')}
          aria-label="Jamophone, welcome screen"
        >
          <Mark size={30} />
          <span className="max-md:hidden">Jamophone</span>
        </button>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2 max-md:gap-0.5 max-sm:flex-wrap">
          <IconButton icon={Settings} label="Settings" onClick={() => openDialog('settings')} />
          <OpenFileButton />
          <button
            type="button"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 font-medium whitespace-nowrap text-primary-foreground hover:enabled:bg-primary/90 max-md:px-2.5"
            onClick={newProject}
          >
            <Plus size={17} aria-hidden />
            New project
          </button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 overflow-auto px-7 pt-8 pb-16">
        <div className="mb-6 flex items-center gap-3.5 max-md:flex-wrap">
          <h1 className="mr-auto text-4xl max-md:w-full">Projects</h1>
          <label className="flex h-9 w-56 items-center gap-2 rounded-lg px-3 text-muted-foreground inset-ring inset-ring-input focus-within:inset-ring-2 focus-within:inset-ring-ring">
            <Search size={16} aria-hidden />
            <input
              className="w-full border-0 bg-background/0 text-foreground placeholder:text-muted-foreground"
              type="search"
              placeholder="Find a project"
              aria-label="Find a project"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <Segmented
            label="Sort projects"
            value={sort}
            onChange={setSort}
            options={[
              { value: 'recent', label: 'Recent' },
              { value: 'name', label: 'Name' },
            ]}
          />
        </div>
        <p className="-mt-3 mb-6 text-muted-foreground">
          <span role="status">{saveStatus}</span>
          {!!projects.length && (
            <button
              type="button"
              className="rounded-md px-2 py-1.5 font-medium text-muted-foreground hover:enabled:bg-accent hover:enabled:text-accent-foreground"
              onClick={() => openProject(project.id)}
            >
              Continue “{project.name}”
            </button>
          )}
        </p>
        {!projects.length ? (
          <div className="grid justify-items-center gap-4 py-24 text-center">
            <Illustration id="marimba" size={96} color={COLORS[1].hex} />
            <h2 className="text-3xl">No projects yet</h2>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 font-medium whitespace-nowrap text-primary-foreground hover:enabled:bg-primary/90"
                onClick={newProject}
              >
                <Plus size={17} aria-hidden />
                New project
              </button>
              <button
                type="button"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-background px-4 font-medium whitespace-nowrap inset-ring inset-ring-input hover:enabled:bg-accent"
                onClick={openExample}
              >
                Explore a sample project
              </button>
            </div>
          </div>
        ) : shown.length ? (
          <ul className="grid grid-cols-1 gap-x-7 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {shown.map((p) => (
              <Tile key={p.id} p={p} open={() => openProject(p.id)} />
            ))}
          </ul>
        ) : (
          <div className="grid justify-items-center gap-4 py-24 text-center">
            <Illustration id="maracas" size={88} color={COLORS[5].hex} />
            <h2 className="text-3xl">No projects called “{query}”</h2>
            <button
              type="button"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-background px-4 font-medium whitespace-nowrap inset-ring inset-ring-input hover:enabled:bg-accent"
              onClick={() => setQuery('')}
            >
              Clear search
            </button>
          </div>
        )}
      </main>
    </div>
  )
}

function Tile({ p, open }: { p: Project; open: () => void }) {
  const { openDialog, duplicateProject } = useApp()
  return (
    <li>
      <button
        type="button"
        className="group block w-full rounded-lg"
        onClick={open}
        aria-label={`Open ${p.name}`}
      >
        <span className="relative isolate grid h-48 place-items-center overflow-hidden rounded-lg border border-solid border-input py-3.5 group-hover:border-foreground">
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 flex">
            {Array.from({ length: p.bars * 4 }, (_, index) => (
              <span key={index} className="flex-1 border-0 border-l border-solid border-border" />
            ))}
          </span>
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 flex">
            {Array.from({ length: p.bars }, (_, index) => (
              <span key={index} className="flex-1 border-0 border-l border-solid border-input" />
            ))}
          </span>
          {p.layers.length ? (
            <Pattern layers={p.layers} bars={p.bars} maxRow={11} />
          ) : (
            <em className="bg-background px-2.5">Empty project</em>
          )}
        </span>
      </button>
      <div className="flex items-center gap-2 pt-2.5 pl-0.5">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg">{p.name}</h2>
          <p className="text-xs text-muted-foreground">{edited(p.editedAt)}</p>
        </div>
        <span className="flex gap-1.5">
          {p.layers.slice(0, 5).map((l) => (
            <Illustration key={l.id} id={l.instrument} size={24} color={l.color} />
          ))}
          {p.layers.length > 5 && <small>+{p.layers.length - 5}</small>}
        </span>
        <Menu
          label={`Options for ${p.name}`}
          items={[
            { label: 'Open', icon: Play, onSelect: open },
            { label: 'Rename', icon: Pencil, onSelect: () => openDialog('rename', p.id) },
            { label: 'Duplicate', icon: Copy, onSelect: () => duplicateProject(p.id) },
            { label: 'Export', icon: Download, onSelect: () => openDialog('export', p.id) },
            'line',
            { label: 'Delete', icon: Trash2, danger: true, onSelect: () => openDialog('delete', p.id) },
          ]}
        >
          <Ellipsis size={18} aria-hidden />
        </Menu>
      </div>
    </li>
  )
}
