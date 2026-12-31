import { ZoomIn, ZoomOut } from 'lucide-react'
import { keysFor } from '../shortcuts'
import { IconButton, Range, TipButton } from './ui'

export function ZoomControl({ zoom, setZoom }: { zoom: number; setZoom: (z: number) => void }) {
  return (
    <>
      <IconButton
        icon={ZoomOut}
        label="Zoom out"
        keys={keysFor('zoomOut')}
        size={17}
        disabled={zoom <= 1}
        onClick={() => setZoom(zoom - 0.5)}
      />
      <Range
        label="Zoom"
        min={1}
        max={4}
        step={0.25}
        value={zoom}
        text={`${zoom * 100}%`}
        onChange={setZoom}
      />
      <IconButton
        icon={ZoomIn}
        label="Zoom in"
        keys={keysFor('zoomIn')}
        size={17}
        disabled={zoom >= 4}
        onClick={() => setZoom(zoom + 0.5)}
      />
      <TipButton
        data-ui="text-btn"
        className="rounded-md px-2 py-1.5 font-medium text-muted-foreground hover:enabled:bg-accent hover:enabled:text-accent-foreground"
        tip="Fit the loop"
        keys={keysFor('zoomFit')}
        disabled={zoom === 1}
        onClick={() => setZoom(1)}
      >
        Fit
      </TipButton>
    </>
  )
}
