# Slider

A number, a time of day, or a start and an end, slid along a painted track.

**Markup:** `<span class="slider"><span class="slider__value">14 hours before a lesson</span><span class="slider__bar"><input type="range"><span class="slider__track" style="--from: 0; --to: .42"><i style="--at: .42"></i></span></span></span>`; a time is `<div class="time-slider"><span class="time-slider__times"><span><input></span></span><span class="slider__track">…</span></div>`, with a second field and a second `<i>` for a start and an end.

- The track is 10px of `lavender-soft`, painted `lavender` up to the blob (or between two), inside a 44px band that takes the press. The blob is 28px of `blue-deep`, an uneven round in a 3px `raised` ring; held, it grows to 1.14.
- A number is said in words over its track (`14 hours before a lesson`, `None`), 600 at 1rem, and lands only on the values worth having (`stops`).
- A time stands over its track as a field (beside it in exact hours, from 761px), so it can still be typed to the minute (`9`, `930` and `9.30` all read as times). Pressed, the whole time is chosen, so the next figure replaces it. Slid, it moves by quarter hours and a start never passes its finish. With no time chosen yet the field reads `--:--` and the blob waits in the middle in `lavender`.
- The range input keeps the keyboard and the spoken value. A finger that turns out to be scrolling moves nothing.
- Prices, fees and a lesson’s length are typed, never slid (21 December 2026, Dan: “slide for a price doesn't make sense actually or lessons”).

## Write

```tsx
<Slider label="Notice" stops={stops} value={value} say={inWords} onChange={setValue} />
<TimeSlider labels={["From", "Until"]} times={[from, until]} onChange={([from, until]) => setHours(from, until)} />
```

`Slider` sets a booking rule and how long a weekly run is paused. `TimeSlider` sets exact hours, hours off and a lesson’s time.

## Source

- `src/components/Slider.tsx#Slider`
- `src/components/Slider.tsx#TimeSlider`
