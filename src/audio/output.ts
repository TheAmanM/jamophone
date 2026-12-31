import { useEffect, useState } from 'react'

// Browsers may expose sink selection on media elements only. The editor
// needs AudioContext support and an already-authorized device with a label.
type Routable = AudioContext & { setSinkId?: (id: string) => Promise<void> }
export function useOutputs(enabled: boolean) {
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>()
  const devices = navigator.mediaDevices
  const supported = !!devices?.enumerateDevices && typeof AudioContext !== 'undefined' &&
    typeof (AudioContext.prototype as Routable).setSinkId === 'function'
  if (!enabled && outputs !== undefined) setOutputs(undefined)
  useEffect(() => {
    if (!enabled || !supported) return
    let revision = 0
    async function load() {
      const request = ++revision
      const list = await devices.enumerateDevices().catch(() => [])
      if (revision === request) setOutputs(list.filter(d =>
        d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default' && d.label))
    }
    const refresh = () => void load()
    refresh()
    devices.addEventListener('devicechange', refresh)
    return () => {
      revision++
      devices.removeEventListener('devicechange', refresh)
    }
  }, [enabled, devices, supported])
  return enabled && !supported ? [] : outputs
}

export async function routeOutput(audio: Routable, id: string) {
  if (!audio.setSinkId) return id === ''
  try {
    await audio.setSinkId(id)
    return true
  } catch {
    return false
  }
}
