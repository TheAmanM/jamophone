import postcss from 'postcss'
import { convert, ordered } from './utilities.mjs'

// A repeating vertical hairline can be drawn with equal flex tracks. Only
// consume a sole numeric binding, with no other inline properties or effects.
export function stripes(el, background, variables, source) {
  if (el.tag.selfClosing || !['div', 'span'].includes(el.name)) return null
  const style = el.tag.attributes.find((a) => a.name?.name === 'style')
  const bindings = style?.value?.expression?.properties
  if (bindings?.length !== 1 || bindings[0].type !== 'ObjectProperty') return null
  const { key, value } = bindings[0]
  const name = (key.type === 'TSAsExpression' ? key.expression : key).value
  if (!/^--[\w-]+$/.test(name)) return null
  const count = source.slice(value.start, value.end)
  if (!/^[\w$]+(?:\.[\w$]+)*$/.test(count)) return null
  const layers = []
  for (const layer of postcss.list.comma(background)) {
    const parts =
      /^linear-gradient\(to right,\s*(\S+) 1px,\s*transparent 1px\) 0 0\s*\/\s*calc\(100% \/ var\((--[\w-]+)\)(?: \/ ([1-9]\d*))?\) 100%$/.exec(
        layer,
      )
    if (!parts || parts[2] !== name) return null
    const color = convert('border-color', parts[1], variables)
    if (!color) return null
    const classes = ordered(['flex-1', 'border-0', 'border-l', 'border-solid', color[0]]).join(' ')
    const length = parts[3] ? count + ' * ' + parts[3] : count
    layers.unshift(
      '<span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 flex">{Array.from({length: ' +
        length +
        '}, (_, index) => <span key={index} className="' +
        classes +
        '" />)}</span>',
    )
  }
  return [
    [style.start, style.end, ''],
    [el.tag.end, el.tag.end, layers.join('')],
  ]
}
