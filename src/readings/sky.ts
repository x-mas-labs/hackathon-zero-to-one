import { AstroTime, Body, Ecliptic, EclipticGeoMoon, GeoVector, SunPosition, e_tilt } from 'astronomy-engine'
import type { Birthday, ReadingTools } from './reading'

// Mean Lahiri at J2000 + precession in longitude (arcseconds per Julian
// century). The library reports true-of-date positions, including nutation.
export function longitudes(date: Date) {
  const time = new AstroTime(date)
  const t = time.tt / 36525
  const offset = 23.857092 + (5028.796195 * t + 1.105435 * t * t + e_tilt(time).dpsi) / 3600
  const sidereal = (value: number) => (value + 360 - offset) % 360
  return {
    moon: sidereal(EclipticGeoMoon(time).lon),
    venus: sidereal(Ecliptic(GeoVector(Body.Venus, time, true)).elon),
    sun: sidereal(SunPosition(time).elon),
  }
}

export function moment(birth: Birthday, time: string, clock: ReadingTools['birthClock']) {
  // Geocentric coordinates need civil time, never the solar correction used by saju.
  const { kst } = clock(birth, time, 'seoul')
  return new Date(Date.UTC(birth.year, birth.month - 1, birth.date) + (kst - 540) * 60000)
}

export function lunarSector(degrees: number) {
  const quarter = Math.floor(degrees * 108 / 360)
  return { star: Math.floor(quarter / 4), pada: quarter % 4 + 1 }
}

// Display only a stable sign when the birth time is unknown. Moon travel can
// span more than one mansion during a day, so never infer a pada from noon.
export function chart(birth: Birthday, time: string, clock: ReadingTools['birthClock']) {
  const positions = (time ? [time] : ['00:00', '06:00', '12:00', '18:00', '23:59'])
    .map(wall => longitudes(moment(birth, wall, clock)))
  const moon = positions[0].moon
  const signs = (key: keyof typeof positions[number]) =>
    [...new Set(positions.map(position => Math.floor(position[key] / 30)))]
  const nearBoundary = (angle: number, divisions: number) => {
    const step = 360 / divisions
    const x = angle % step
    return Math.min(x, step - x) < 0.02
  }
  return {
    moon: signs('moon'), sun: signs('sun'), venus: signs('venus'),
    lunar: time ? lunarSector(moon) : undefined,
    boundary: positions.some(p => Object.values(p).some(x => nearBoundary(x, 12)))
      || (!!time && nearBoundary(moon, 108)),
  }
}
