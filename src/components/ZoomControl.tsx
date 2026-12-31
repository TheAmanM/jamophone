import { ZoomIn, ZoomOut } from 'lucide-react'
import { IconButton, Range } from './ui'

export function ZoomControl({ zoom, setZoom }: { zoom: number; setZoom: (z: number) => void }) {
  return (
    <>
      <IconButton icon={ZoomOut} label="Zoom out" keys="−" size={17} disabled={zoom <= 1} onClick={() => setZoom(zoom - 0.5)} />
      <Range label="Zoom" min={1} max={4} step={0.25} value={zoom} text={`${zoom * 100}%`} onChange={setZoom} />
      <IconButton icon={ZoomIn} label="Zoom in" keys="+" size={17} disabled={zoom >= 4} onClick={() => setZoom(zoom + 0.5)} />
      <button type="button" className="text-btn" disabled={zoom === 1} onClick={() => setZoom(1)}>Fit</button>
    </>
  )
}
