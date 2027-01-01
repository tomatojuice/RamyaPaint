// Four independent illustration layers in the starter document.
export function scene(c: CanvasRenderingContext2D, n: number) {
  let s = 34;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  function fill(color: string | CanvasGradient) {
    c.fillStyle = color;
    c.fill();
  }
  function path(d: string, color: string | CanvasGradient) {
    c.fillStyle = color;
    c.fill(new Path2D(d));
  }
  function oval(
    x: number,
    y: number,
    w: number,
    h: number,
    col: string,
    a = 0,
  ) {
    c.beginPath();
    c.ellipse(x, y, w, h, a, 0, 7);
    fill(col);
  }
  function gradient(y: number, end: number, colors: string[]) {
    let g = c.createLinearGradient(0, y, 0, end);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  }
  const snow = "#fff2da";
  if (n === 0) {
    c.fillStyle = gradient(0, 720, [
      "#836ab3",
      "#dc91b4",
      "#ffa79a",
      "#ffd793",
      "#ffe6bf",
    ]);
    c.fillRect(0, 0, 1600, 1200);
    const g = c.createRadialGradient(1030, 445, 112, 1030, 445, 395);
    g.addColorStop(0, "#ffea8e95");
    g.addColorStop(1, "#fff39400");
    c.fillStyle = g;
    c.fillRect(0, 0, 1600, 850);
    oval(1030, 445, 127, 127, "#fff8d5");
    for (const [x, y, w] of [
      [1250, 252, 520],
      [32, 386, 458],
      [1290, 445, 312],
      [593, 196, 201],
      [915, 510, 194],
      [302, 484, 314],
    ]) {
      for (let j = 0; j < 44; j++) {
        const t = r();
        oval(
          x + w * t,
          y - r() * 36 * Math.sin(t * Math.PI),
          w * (0.07 + r() * 0.22),
          r() * 11 + 1,
          "#ffe7d298",
          -0.025,
        );
      }
    }
  }
  if (n === 1) {
    path(
      "M0 480 L252 526 410 459 565 500 815 596 1012 556 1089 571 1321 478 1495 504 1600 449 V760 H0Z",
      "#dc8e9b",
    );
    path(
      "M0 642 Q309 538 496 379 L559 325 642 321 Q814 488 1165 622 L1600 660 V755H0Z",
      gradient(320, 704, ["#735998", "#ac7eb1", "#eda298"]),
    );
    path(
      "M613 330 Q850 517 1100 613 L871 557 750 518 711 523 591 406 499 483Z",
      "#f7acac",
    );
    path(
      "M396 455 L559 325 641 321 734 397 839 468 711 416 743 456 635 384 663 434 604 378 577 406 579 361 488 447 514 401Z",
      snow,
    );
    path(
      "M0 522L150 554 210 577 316 589 469 641 655 653 911 682 1105 626 1285 552 1330 558 1600 460V753H0Z",
      "#896399",
    );
    path(
      "M0 575Q159 605 265 649L595 709H0Z M1600 530L1447 582 1374 591 1182 671 1041 707H1600Z",
      "#503f78",
    );
    c.fillStyle = gradient(696, 1200, [
      "#ffbf9e",
      "#df90ad",
      "#a77ab1",
      "#625595",
    ]);
    c.fillRect(0, 696, 1600, 504);
    for (let i = 0; i < 730; i++) {
      let x = r() * 1600,
        y = 700 + r() * 500;
      oval(
        x,
        y,
        4 + r() * 75,
        1 + r() * 3,
        Math.abs(x - 1030) < Math.pow(r(), 2) * (y - 500) * 0.48
          ? "#fff0b9"
          : r() < 0.48
            ? "#ffe1c14d"
            : "#57376931",
      );
    }
    path(
      "M0 625Q330 667 412 710H0Z M1600 590Q1474 639 1263 705H1600Z",
      "#3f365f",
    );
    for (let j = 0; j < 190; j++) {
      let x = r() * 360,
        y = 673 + (37 * x) / 360,
        h = r() * 100 * (1 - x / 360);
      path("M" + x + " " + y + "l10 -" + h + " 6 " + h + "Z", "#3f365f");
    }
  }
  if (n === 2) {
    c.save();
    c.translate(844, 844);
    path("M-92 0 Q0 9 85 -2 L61 17 H-66Z M10 -179h4V2h-4Z", "#392f5a");
    path(
      "M4 -169V-10L-78 -16Q-19 -90 4 -169 M21 -133L74 -16 20 -9Z",
      "#fff4cf",
    );
    path("M-78 -16L4 -29V-10Z M20 -9L20 -25L74 -16Z", "#ffc99b");
    for (let i = 0; i < 32; i++)
      oval(
        r() * 98 - 51,
        22 + r() * 68,
        5 + r() * 39,
        1 + r() * 3,
        "#4b35565e",
      );
    c.restore();
    for (let [x, y, z] of [
      [866, 291, 1],
      [937, 247, 0.6],
      [1130, 338, 0.75],
      [1200, 307, 0.42],
      [795, 242, 0.45],
    ]) {
      c.save();
      c.translate(x, y);
      c.scale(z, z);
      path(
        "M-33 -12Q-12 -14 0 0Q15 -22 41 -20Q13 -12 2 9Q-15 -6 -33 -12",
        "#493769",
      );
      c.restore();
    }
  }
  if (n === 3) {
    const dark = "#332444";
    function flower(x: number, y: number, w: number) {
      c.save();
      c.translate(x, y);
      c.rotate(r() * 6);
      let col = ["#feadc5", "#ffc4ca", "#ffded8", "#e47eaa", "#fff1e3"][
        Math.floor(r() * 5)
      ];
      for (let i = 0; i < 5; i++) {
        c.rotate(1.257);
        oval(0, -w * 0.64, w * 0.37, w * 0.61, col);
        oval(0, -w * 0.33, w * 0.11, w * 0.31, "#e2638f99");
      }
      oval(0, 0, w * 0.19, w * 0.19, "#ffe6a8");
      c.restore();
    }
    function b(
      x: number,
      y: number,
      a: number,
      l: number,
      w: number,
      k: number,
    ) {
      let u = x + Math.cos(a) * l,
        v = y + Math.sin(a) * l;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo((x + u) / 2 + r() * 32, (y + v) / 2 - 18, u, v);
      c.lineWidth = w;
      c.lineCap = "round";
      c.strokeStyle = dark;
      c.stroke();
      if (k > 0) {
        b(u, v, a + 0.36 * r(), l * 0.77, w * 0.62, k - 1);
        b(u, v, a - 0.92 * r(), l * 0.66, w * 0.52, k - 1);
        if (k === 3) b(u, v, a + 0.8, l * 0.7, w * 0.55, k - 1);
      } else
        for (let i = 0; i < 7; i++)
          flower(u + r() * 86 - 43, v + r() * 76 - 38, 6 + r() * 17);
    }
    b(-65, 228, -0.32, 237, 46, 5);
    b(-80, 83, 0.81, 174, 35, 5);
    b(1628, 100, 2.7, 176, 31, 5);
    b(1660, 1234, -2.32, 224, 52, 5);
    b(1645, 1160, 3.25, 185, 50, 5);
    b(-40, 1220, -0.52, 155, 32, 4);
    for (let i = 0; i < 57; i++) {
      let x = r() * 1600,
        y = r() * 1200;
      oval(
        x,
        y,
        5 + r() * 12,
        3 + r() * 4,
        r() < 0.5 ? "#ffdae0" : "#ed8ca8",
        r() * 5,
      );
    }
  }
}
