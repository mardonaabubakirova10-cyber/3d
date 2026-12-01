import type { CatalogItem } from '../core/types'
import { cmToScene } from '../core/units'

// Собственные простые модели (этапы 13, 21): всё строится в габаритах карточки, начало — центр основания,
// лицевая сторона — локальная +Z.

type Triple = [number, number, number]
const m = (v: Triple): Triple => [cmToScene(v[0]), cmToScene(v[1]), cmToScene(v[2])]

function Box({ size, at, color, glow = false, metal = 0, rough = 0.7 }: {
  size: Triple; at: Triple; color: string; glow?: boolean; metal?: number; rough?: number
}) {
  return (
    <mesh position={m(at)} castShadow={!glow} receiveShadow>
      <boxGeometry args={m(size)} />
      <meshStandardMaterial color={color} metalness={metal} roughness={rough} emissive={glow ? '#ffd9a0' : '#000000'} emissiveIntensity={glow ? 1.4 : 0} />
    </mesh>
  )
}

function Cyl({ top, bottom = top, height, at, color, glow = false, metal = 0 }: {
  top: number; bottom?: number; height: number; at: Triple; color: string; glow?: boolean; metal?: number
}) {
  return (
    <mesh position={m(at)} castShadow={!glow} receiveShadow>
      <cylinderGeometry args={[cmToScene(top), cmToScene(bottom), cmToScene(height), 24]} />
      <meshStandardMaterial color={color} metalness={metal} roughness={0.6} emissive={glow ? '#ffd9a0' : '#000000'} emissiveIntensity={glow ? 1.4 : 0} />
    </mesh>
  )
}

const WHITE = '#f4f5f7'
const WOOD = '#b08a64'
const STEEL = '#aeb6c0'
const DARK = '#39414d'

export function ProceduralModel({ item, lit }: { item: CatalogItem; lit: boolean }) {
  const { widthCm: w, depthCm: d, heightCm: h } = item
  const front = d / 2
  switch (item.procedural) {
    case 'toilet':
      return (<>
        <Box size={[w, 40, 18]} at={[0, 55, -d / 2 + 9]} color={WHITE} rough={0.25} />
        <Cyl top={w / 2 - 2} bottom={w / 3} height={40} at={[0, 20, front - w / 2]} color={WHITE} />
        <Box size={[w - 6, 4, d - 20]} at={[0, 42, 9]} color="#dfe3ea" />
      </>)
    case 'washbasin':
    case 'kitchen_sink':
    case 'kitchen_base':
      return (<>
        <Box size={[w, h - 8, d - 2]} at={[0, (h - 8) / 2, -1]} color={item.procedural === 'washbasin' ? WHITE : '#d9c7a8'} />
        <Box size={[w, 8, d]} at={[0, h - 4, 0]} color={DARK} rough={0.35} />
        {item.procedural !== 'kitchen_base' && (<>
          <Box size={[Math.min(w - 12, 50), 1, d - 16]} at={[0, h + 0.2, 2]} color={STEEL} metal={0.8} rough={0.3} />
          <Cyl top={2} height={14} at={[0, h - 7, -d / 2 + 8]} color={STEEL} metal={0.9} />
        </>)}
        <Box size={[20, 2, 1]} at={[0, h - 18, front - 0.5]} color={STEEL} metal={0.8} />
      </>)
    case 'bathtub':
      return (<>
        <Box size={[w, h - 4, d]} at={[0, (h - 4) / 2, 0]} color={WHITE} rough={0.2} />
        <Box size={[w - 16, 2, d - 16]} at={[0, h - 3, 0]} color="#bfe0f2" rough={0.1} />
        {[-1, 1].map((s) => <Box key={s} size={[w, 4, 6]} at={[0, h - 2, s * (d / 2 - 3)]} color={WHITE} />)}
      </>)
    case 'shower':
      return (<>
        <Box size={[w, 10, d]} at={[0, 5, 0]} color={WHITE} />
        {[-1, 1].map((x) => [-1, 1].map((z) => <Box key={`${x}${z}`} size={[3, h - 10, 3]} at={[x * (w / 2 - 1.5), h / 2 + 5, z * (d / 2 - 1.5)]} color={STEEL} metal={0.8} />))}
        <mesh position={m([0, h / 2 + 5, front - 1])}>
          <boxGeometry args={m([w - 6, h - 10, 1])} />
          <meshStandardMaterial color="#bfe0f2" transparent opacity={0.25} depthWrite={false} />
        </mesh>
        <Cyl top={9} height={2} at={[0, h - 8, -d / 4]} color={STEEL} metal={0.9} />
      </>)
    case 'washer':
      return (<>
        <Box size={[w, h, d - 2]} at={[0, h / 2, -1]} color={WHITE} rough={0.3} />
        <mesh position={m([0, h * 0.45, front - 1])} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[cmToScene(18), cmToScene(18), cmToScene(2), 32]} />
          <meshStandardMaterial color={DARK} metalness={0.4} roughness={0.2} />
        </mesh>
        <Box size={[w - 8, 8, 1]} at={[0, h - 9, front - 0.5]} color="#cfd5de" />
      </>)
    case 'hamper':
      return (<>
        <Cyl top={w / 2} bottom={w / 2 - 4} height={h - 4} at={[0, (h - 4) / 2, 0]} color="#c9a77c" />
        <Cyl top={w / 2} height={4} at={[0, h - 2, 0]} color={WOOD} />
      </>)
    case 'fridge':
      return (<>
        <Box size={[w, h, d - 3]} at={[0, h / 2, -1.5]} color="#dde1e7" metal={0.4} rough={0.35} />
        <Box size={[w - 1, 1, 1]} at={[0, h * 0.62, front - 2.5]} color={DARK} />
        {[h * 0.72, h * 0.45].map((y) => <Box key={y} size={[3, 28, 3]} at={[-w / 2 + 9, y, front - 1.5]} color={STEEL} metal={0.9} />)}
      </>)
    case 'wardrobe':
      return (<>
        <Box size={[w, h, d - 4]} at={[0, h / 2, -2]} color={WOOD} />
        {[-1, 1].map((s) => <Box key={s} size={[w / 2 - 2, h - 8, 2]} at={[(s * w) / 4, h / 2, front - 3]} color={s < 0 ? '#e9e1d3' : '#cfe0ea'} rough={0.3} />)}
        {[-1, 1].map((s) => <Box key={s} size={[2, 40, 2]} at={[s * 6, h / 2, front - 1]} color={STEEL} metal={0.9} />)}
      </>)
    case 'shoe_rack':
      return (<>
        {[4, h / 2, h - 2].map((y) => <Box key={y} size={[w, 4, d]} at={[0, y, 0]} color={WOOD} />)}
        {[-1, 1].map((s) => <Box key={s} size={[4, h, d]} at={[s * (w / 2 - 2), h / 2, 0]} color={WOOD} />)}
      </>)
    case 'rug':
      return (<>
        <Box size={[w, h, d]} at={[0, h / 2, 0]} color="#b4564a" rough={1} />
        <Box size={[w - 24, 0.4, d - 24]} at={[0, h + 0.1, 0]} color="#e6d3b3" rough={1} />
      </>)
    case 'floor_lamp':
      return (<>
        <Cyl top={w / 3} height={3} at={[0, 1.5, 0]} color={DARK} metal={0.6} />
        <Cyl top={1.5} height={h - 38} at={[0, (h - 38) / 2, 0]} color={DARK} metal={0.6} />
        <Cyl top={w / 3} bottom={w / 2} height={35} at={[0, h - 17.5, 0]} color="#f3e6c8" glow={lit} />
      </>)
    case 'table_lamp':
      return (<>
        <Cyl top={8} height={3} at={[0, 1.5, 0]} color={DARK} metal={0.6} />
        <Cyl top={1.5} height={h - 22} at={[0, (h - 22) / 2, 0]} color={STEEL} metal={0.8} />
        <Cyl top={w / 3} bottom={w / 2} height={20} at={[0, h - 10, 0]} color="#f3e6c8" glow={lit} />
      </>)
    case 'wall_sconce':
      return (<>
        <Box size={[10, h - 6, 2]} at={[0, h / 2, -d / 2 + 1]} color={DARK} metal={0.6} />
        <Box size={[3, 3, d - 8]} at={[0, h / 2, -3]} color={DARK} metal={0.6} />
        <Cyl top={w / 3} bottom={w / 2.4} height={18} at={[0, h - 10, 2]} color="#f3e6c8" glow={lit} />
      </>)
    case 'chandelier_classic':
      return (<>
        <Cyl top={1.5} height={h - 18} at={[0, h - (h - 18) / 2, 0]} color="#b8923c" metal={0.9} />
        <Cyl top={9} height={10} at={[0, 18, 0]} color="#b8923c" metal={0.9} />
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const a = (i * Math.PI) / 3
          const x = Math.cos(a) * (w / 2 - 6)
          const z = Math.sin(a) * (d / 2 - 6)
          return (
            <group key={i}>
              <group rotation={[0, -a, 0]}><Box size={[w / 2 - 6, 2, 2]} at={[(w / 2 - 6) / 2, 15, 0]} color="#b8923c" metal={0.9} /></group>
              <Cyl top={4} bottom={5} height={12} at={[x, 21, z]} color="#fff3d6" glow={lit} />
            </group>
          )
        })}
      </>)
    case 'chandelier_round':
      return (<>
        <Cyl top={1} height={h - 8} at={[0, h - (h - 8) / 2, 0]} color={DARK} metal={0.6} />
        <mesh position={m([0, 6, 0])} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[cmToScene(w / 2 - 4), cmToScene(4), 12, 48]} />
          <meshStandardMaterial color="#f7f1e2" emissive={lit ? '#ffd9a0' : '#000000'} emissiveIntensity={lit ? 1.4 : 0} />
        </mesh>
        {[0, 1, 2].map((i) => (
          <group key={i} rotation={[0, (i * Math.PI * 2) / 3, 0]}><Box size={[w / 2 - 4, 1, 1]} at={[(w / 2 - 4) / 2, 8, 0]} color={DARK} /></group>
        ))}
      </>)
    case 'chandelier_plafond':
      return (<>
        <Cyl top={w / 2} height={4} at={[0, h - 2, 0]} color={STEEL} metal={0.8} />
        <Cyl top={w / 2 - 2} bottom={w / 3} height={h - 4} at={[0, (h - 4) / 2, 0]} color="#f7f1e2" glow={lit} />
      </>)
    default:
      return <Box size={[w, h, d]} at={[0, h / 2, 0]} color="#4c9aff" />
  }
}
