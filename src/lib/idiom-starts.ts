import { SHEET, type IdiomStroke, type PaintName } from "@/lib/idiom-painting";

/**
 * How each painting begins. The brush paints the hard part of what the idiom
 * says, word for word, and leaves its point to the student: the cherry, the
 * rain, the toad. An idiom without one has a blank sheet.
 *
 * A stroke is a shape, a paint and a brush, then its places on the sheet:
 * d a disc and r a ring (middle, half its width and height), f a block (corner,
 * width and height), p a line through every place, or a dab at only one.
 */
const STARTS: Record<string, string> = {
  "partir o coco a rir": "db 500 390 250 215|dc 500 390 170 140|pn1 395 385 425 350 455 385|pn1 545 385 575 350 605 385",
  "partir a loiça toda": "dl 500 380 290 230|rc2 500 380 175 125",
  "à sombra da bananeira": "pb2 430 660 445 520 430 380 450 270|pg2 450 260 340 170 200 230|pg2 450 260 560 150 720 200|pg2 450 260 330 290 240 400|pg2 450 260 590 290 690 400|pg2 450 250 430 150 470 90|po1 470 310 500 350 495 390|po1 440 315 455 365 440 400",
  "ficar a ver navios": "pb2 540 440 590 480 760 480 810 440|pc2 675 400 675 200|pc2 730 390 730 260|pn2 110 570 250 545 390 575 540 545 690 575 880 550|pn2 110 650 260 625 420 655 580 625 730 655 890 630",
  "ir com os porcos": "do 450 400 230 160|do 690 360 115 105|po2 340 520 335 630|po2 550 520 555 630|po2 630 270 610 220|po2 730 265 750 215|db 760 385 50 42|pn1 690 330",
  "ter muita lata": "fl 340 190 320 420|fo 340 330 320 130|rn1 500 195 150 38|pn1 350 605 420 625 580 625 650 605",
  "engolir sapos": "db 500 400 210 165|ro2 500 395 250 205|pc2 400 265 400 290|pc2 500 245 500 275|pc2 600 265 600 290",
  "nascer com o rabo virado para a lua": "dc 700 230 170 165|dl 650 190 40 34|pl2 750 270|pn2 90 650 300 610 560 630 900 600",
  "cereja no topo do bolo": "fl 220 480 560 150|fc 300 340 400 140|po2 310 350 360 385 420 345 480 390 540 345 600 385 690 350|pn2 160 660 840 660",
  "vai chatear o camões": "dc 500 320 135 160|pb2 385 370 410 470 500 520 590 470 615 370|pb2 390 260 430 170 520 150 600 190 615 270|pn2 445 310|pn1 390 260 610 350|pn1 555 315|pl2 300 610 380 570 460 610 540 570 620 610 700 575",
  "nem que a vaca tussa": "dc 500 350 170 190|do 500 510 140 80|pc2 330 280 240 250|pc2 670 280 760 250|pb1 400 190 370 120 400 70|pb1 600 190 630 120 600 70|dn 590 290 62 70|pn1 425 330|pc1 590 330|pb1 455 510|pb1 545 510",
  "tirar o cavalinho da chuva": "db 460 440 190 100|pb2 610 400 660 310 690 250|pb2 690 240 770 290 800 310|pb2 340 510 330 640|pb2 560 510 570 640|pn1 590 360 615 280 660 200|pn1 580 340 595 270 635 205|pn1 280 420 220 480 225 580|pc1 715 245",
  "ter mais olhos que barriga": "do 500 570 150 120|dc 320 230 120 78|dn 330 235 42 42|dc 650 200 120 78|dn 640 205 42 42|pb1 500 575",
  "lágrimas de crocodilo": "pg2 160 420 380 400 600 390 780 330|pg2 200 460 400 440 620 430 800 380|dg 700 270 85 75|pg2 190 580 420 590 640 570 800 470|pc1 240 500 270 535 300 495 330 535 360 495 390 530 420 490 450 530 480 485|dc 705 265 42 40|pn1 710 268",
  "nariz empinado": "dc 430 390 200 220|po2 590 350 690 270 740 200|pn1 470 330 505 350 540 330|pb1 540 490 580 475 610 480|pn1 455 270 500 245 545 260",
  "paninhos quentes": "fl 270 520 460 105|fo 295 410 410 105|fc 280 300 440 105|pb1 300 465 700 465|pg1 290 575 710 575",
  "quem tem boca vai a roma": "po2 110 420 200 350 255 375 310 350 400 420|po2 110 430 255 520 400 430|pb1 120 425 255 435 390 425|fl 620 250 270 100|fl 620 350 270 110|pn2 680 420|pn2 755 420|pn2 830 420|pn1 680 300|pn1 755 300|pn1 830 300",
  "ficar em águas de bacalhau": "dl 440 300 230 110|pl2 640 290 760 190|pl2 640 310 760 410|pg1 420 230 470 300 420 370|pn1 310 280|pn2 110 540 260 505 410 540 560 505 710 540 880 510",
  "dor de cotovelo": "pl2 230 120 320 330 400 520|pl2 300 100 390 310 460 490|pc2 440 560 580 420 700 270|pc2 410 520 550 380 660 240|dc 720 210 75 70",
  "ainda não caiu a ficha": "fg 270 130 460 500|pn2 430 290 570 290|pc1 420 250 580 250|fn 380 460 240 90",
  "estar de trombas": "dg 250 280 130 160|dg 750 280 130 160|dl 500 270 200 180|pl2 500 400 510 510 490 610 420 660 350 640|pl2 470 400 475 500 450 590 400 620|pn1 415 280|pn1 585 280",
  "acordar com os pés de fora": "fl 190 90 620 180|fn 190 260 620 180|dc 390 540 85 130|dc 610 540 85 130|po1 370 590 395 600 420 590|po1 590 590 615 600 640 590",
  "cão que ladra não morde": "db 400 510 160 160|db 540 280 130 110|pb2 620 300 720 310|pn2 450 220 400 290 410 370|pn2 740 280|pn1 560 250|pb2 270 600 190 530 180 450|po2 430 390 500 400 560 380",
  "muitos anos a virar frangos": "pn1 90 370 910 370|db 470 380 220 150|pb2 640 440 730 510 760 570|pb2 590 480 660 560 670 620|pc2 770 590|pc2 675 640|po1 380 320 440 295 510 295",
  "ter a pulga atrás da orelha": "dc 460 370 190 260|pb1 370 330 390 220 480 180 570 240 575 360 510 430 500 510 440 560|pb1 450 300 500 290 510 350 460 390",
  "encontrar uma agulha no palheiro": "pc2 170 630 270 420 390 300 500 240 610 300 730 420 830 630|pc2 260 620 370 420 500 330 630 420 740 620|pc2 350 620 500 450 650 620|pb1 300 560 420 400|po1 520 330 600 480|pb1 610 600 700 470|po1 400 600 500 420|pb1 220 620 330 480",
  "cabeça na lua": "dc 500 280 220 210|dl 410 210 46 40|pl2 590 370|pl1 560 170|po2 500 510 500 590|po2 260 690 340 610 500 590 660 610 740 690",
  "dizer cobras e lagartos": "po2 90 380 180 310 235 335 290 310 370 385|po2 90 400 235 500 370 400|pg2 260 410 400 350 500 450 620 360 730 440 840 380|pc1 830 370|po1 880 375 930 350",
  "burro velho não aprende línguas": "pl2 420 270 380 170 370 80|pl2 580 270 620 170 630 80|dl 500 380 150 200|dc 500 550 125 90|pn1 435 350|pn1 565 350|pg1 455 550|pg1 545 550|pc1 400 300 440 290|pc1 560 290 600 300",
  "memória de elefante": "dl 390 370 240 170|dl 670 290 130 120|pl2 760 330 830 450 810 590|pl2 260 490 255 640|pl2 400 510 400 640|pl2 530 490 535 640|dg 610 290 80 105|pn1 715 260",
  "barata tonta": "db 500 430 150 220|dn 500 200 78 58|pn1 470 160 400 90 300 100|pn1 530 160 600 90 700 100|pn1 500 270 500 620|pc1 475 195|pc1 525 195",
  "meter o rossio na rua da betesga": "fl 90 130 330 520|fo 580 130 330 520|pn2 180 250|pn2 320 250|pn2 180 400|pn2 320 400|pc2 670 250|pc2 810 250|pc2 670 400|pc2 810 400",
  "pensar na morte da bezerra": "db 360 460 150 170|pb2 240 370 160 340|pb2 480 370 560 340|dc 360 560 110 75|pn1 305 440|pn1 415 440|pb1 325 560|pb1 395 560|dl 720 190 170 110|pl2 590 310|pl1 545 350",
  "chover a potes": "dg 330 180 150 90|dg 500 150 170 110|dg 670 190 150 85|db 380 500 95 85|pb2 300 420 460 420|pb1 480 460 520 500 480 540",
  "ferver em pouca água": "fn 270 330 460 240|pn2 190 400 270 400|pn2 730 400 810 400|pl2 260 330 740 330|po2 360 660 380 610|po2 500 660 500 600|po2 640 660 620 610",
  "pentear macacos": "db 290 370 75 75|db 710 370 75 75|db 500 340 200 180|dc 500 400 140 110|pn1 445 360|pn1 555 360|pb1 440 440 500 470 560 440|pb1 485 405",
  "dar com a língua nos dentes": "pb2 190 190 340 130 500 160 660 130 810 190|pc2 290 230 290 300|pc2 375 230 375 310|pc2 460 230 460 315|pc2 545 230 545 315|pc2 630 230 630 310|pc2 715 230 715 300|do 500 520 130 150",
  "quem não tem cão, caça com gato": "dn 440 490 150 165|dn 500 270 130 110|pn2 410 200 395 130|pn2 590 200 605 130|pn2 320 610 190 590 160 480 190 400|pc2 455 265|pc2 545 265|pn1 455 265|pn1 545 265|po1 500 310",
  "à grande e à francesa": "do 500 270 170 90|pc2 290 150 320 290 400 380 500 400 600 380 680 290 710 150|pc2 500 420 500 610|pc2 370 650 500 635 630 650",
  "línguas de perguntador": "dl 500 460 330 170|rc1 500 460 240 110|po2 360 470 470 430 590 460 660 440|po2 360 490 470 460 590 490 650 470",
  "a pensar morreu um burro": "pg2 300 340 270 250 250 170|pg2 420 340 450 250 470 170|dg 360 440 130 170|dc 360 570 105 75|pn1 305 440 330 430|pn1 390 430 415 440|dc 710 200 170 115|pc2 570 320|pc1 520 360",
  "é canja": "dc 500 390 310 220|do 500 390 225 145",
  "grão a grão enche a galinha o papo": "dc 460 430 210 165|pc2 290 380 210 290 200 220|pc2 590 350 640 260|dc 660 230 85 80|po2 625 145 660 125 700 150|po1 740 235 790 250|pn1 675 215|po1 420 590 415 670|po1 510 590 515 670",
  "com uma perna às costas": "dc 480 150 80 80|po2 470 260 460 430|po2 510 260 500 430|pn2 480 460 490 560 480 660|pb2 480 680 540 680|pc2 430 280 330 340 290 260",
  "feito ao bife": "db 470 400 250 180|pc2 240 370 290 250 420 200 580 220 690 310 710 430|po2 400 400 470 380|rc2 560 420 40 34",
  "abanar o capacete": "dc 540 420 140 130|do 480 310 220 180|pb2 480 370 600 370 730 380|pc1 330 250 440 180 580 190|pn1 610 440|pb1 570 500 610 510 640 490",
  "rés-vés campo de ourique": "fo 130 220 520 290|fc 180 270 420 90|pn2 260 550|pn2 520 550|pn1 390 210 440 120 520 120|fl 710 90 190 540|pn2 805 200|pn2 805 340|pn1 80 600 690 600",
  "meter a pata na poça": "dn 500 600 340 80|pb2 440 80 440 300 450 500|pb2 510 80 510 300 510 490|pb2 450 540 560 550 640 560|pl1 260 590 340 580|pl1 680 610 760 600",
  "soltar a franga": "do 500 430 190 150|po2 350 390 260 300 230 180|po2 650 390 740 300 770 180|po2 500 300 500 240|do 500 210 80 75|pb2 470 120 500 100 530 120|pc2 500 235|pn1 470 200|pn1 530 200|pb1 460 580 450 660|pb1 540 580 550 660",
  "mais vale um pássaro na mão que dois a voar": "dc 360 590 190 85|pc2 480 570 600 550 700 570|pc2 480 610 590 610 680 630|pc2 260 530 230 460|dl 370 400 140 95|dl 480 320 70 65|pl2 260 370 180 310|po1 540 315 585 325|pn1 490 305",
  "más línguas": "ro2 500 270 260 130|dn 500 270 180 60|pb2 480 330 480 480 430 610|pb2 520 330 520 480 570 610",
  "filho de peixe sabe nadar": "dg 420 300 260 145|pg2 650 290 780 180|pg2 650 310 780 420|pl2 380 190 470 130 540 190|pl1 370 240 420 300 370 360|dc 270 270 46 44|pn1 265 272",
};

const PAINTS: Record<string, PaintName> = { n: "navy", o: "coral", b: "brick", l: "lilac", g: "grape", c: "cream" };
/** Half the thick brush, and how far on each pass of it goes when it fills a shape. */
const EDGE = 38;
const PASS = 56;
/** The places along a stroke are this far apart, as a hand leaves them. */
const STEP = 16;

/** A loop from its rim inwards, as far as it is asked to go round. */
function loop(cx: number, cy: number, rx: number, ry: number, rounds: number, inwards: number): number[] {
  const steps = Math.ceil((rounds * Math.PI * (rx + ry)) / STEP / (1 + inwards * 0.6)) + 6;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const on = i / steps;
    const left = 1 - inwards * on;
    const at = -2 + on * rounds * Math.PI * 2;
    return [cx + rx * left * Math.cos(at), cy + ry * left * Math.sin(at)];
  }).flat();
}

/** A smooth way through every place. */
function through(places: number[]): number[] {
  const at = (i: number) => { const k = Math.min(Math.max(i, 0), places.length / 2 - 1); return [places[2 * k], places[2 * k + 1]]; };
  const way = places.slice(0, 2);
  for (let i = 0; i + 1 < places.length / 2; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / STEP));
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      for (const k of [0, 1]) way.push(b[k] + 0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k]))));
    }
  }
  return way;
}

function strokes(written: string): IdiomStroke[] {
  const [kind, ...numbers] = written.split(" ");
  const [shape, paint, size] = kind;
  const [x, y, w, h] = numbers.map(Number);
  const thick = size !== "1";
  let lines: number[][];
  if (shape === "d") lines = [loop(x, y, Math.max(w - EDGE, 4), Math.max(h - EDGE, 4), Math.max(1.2, Math.min(w, h) / PASS), 0.9)];
  else if (shape === "r") lines = [loop(x, y, w, h, 1.06, 0)];
  else if (shape === "f") {
    const rows = Math.max(2, Math.ceil((h - 2 * EDGE) / PASS) + 1);
    const passes = Array.from({ length: rows }, (_, i) => {
      const down = y + EDGE + ((h - 2 * EDGE) * i) / (rows - 1);
      const [from, to] = i % 2 ? [x + w - EDGE, x + EDGE] : [x + EDGE, x + w - EDGE];
      return [from, down, from, down, to, down, to, down];
    });
    // Back to the pot every other pass, before the brush runs dry.
    lines = passes.flatMap((_, i) => i % 2 ? [] : [through(passes.slice(i, i + 2).flat())]);
  } else lines = [through(numbers.map(Number))];
  return lines.map((points) => ({ colour: PAINTS[paint], size: thick ? 2 : 1, points: points.map((at, i) => Math.round(Math.min(Math.max(at, 0), i % 2 ? SHEET.height : SHEET.width))) }));
}

/** The strokes the brush begins an idiom with, if it knows how. */
export function startOf(expression: string): IdiomStroke[] | null {
  const written = STARTS[expression.normalize("NFC").toLowerCase().replace(/[\s.!?…]+$/, "").trim()];
  return written ? written.split("|").flatMap(strokes) : null;
}
