"""Vaqt qatorlari prognozi: modellar o'tgan kunlarda sinaladi (rolling-origin backtest), eng kam xato qilgani tanlanadi.

Kirish: P x D matritsa (P qator, D yopilgan kun), qator hali boshlanmagan kunlar NaN.
ML modellar (Ridge, gradient boosting) barcha qatorlarda birga o'rgatiladi: nishon qatorning
o'z darajasiga (28 kunlik o'rtacha) bo'linadi, shuning uchun kam sotiladigan tovar ham foyda ko'radi.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

MIN_TRAIN = 14      # shundan kam kunda sinov o'tkazilmaydi
ML_MIN_TRAIN = 28   # ML uchun eng kam o'rgatish kunlari
MAX_FOLDS = 6
MAX_ROWS = 120_000

LABELS = {  # i18n
    "mean28": "28 kunlik o'rtacha",
    "mean7": "7 kunlik o'rtacha",
    "weekday": "Hafta kunlari bo'yicha o'rtacha",
    "ewm": "Eksponensial silliqlash",
    "ridge": "Ridge regressiya (ML)",
    "gbm": "Gradient boosting (ML)",
}
ML = ("ridge", "gbm")


@dataclass
class Forecast:
    pred: np.ndarray            # P x H
    model: str
    error: float | None         # sinovdagi nisbiy xato (0.2 = 20%), sinov bo'lmasa None
    band: float | None          # kunlik xatoning 80% li chegarasi, daraja ulushida
    level: np.ndarray           # P, oxirgi 28 kunlik o'rtacha
    folds: int

    @property
    def is_ml(self) -> bool:
        return self.model in ML


def _nanmean(a: np.ndarray, axis: int) -> np.ndarray:
    n = np.sum(~np.isnan(a), axis=axis)
    return np.where(n > 0, np.nansum(a, axis=axis) / np.maximum(n, 1), 0.0)


def _stats(y: np.ndarray, s: int, horizon: int) -> dict[str, np.ndarray]:
    """Faqat s-kungacha bo'lgan tarixdan hisoblangan oddiy prognozlar, har biri P x H."""
    hist = y[:, :s]
    level = _nanmean(hist[:, -28:], 1)
    mean7 = _nanmean(hist[:, -7:], 1)

    # Hafta kuni indeksi: kam kuzatuvda 1 ga tortiladi
    recent = hist[:, -56:]
    offset = s - recent.shape[1]
    base = _nanmean(recent, 1)
    index = np.ones((len(y), 7))
    for d in range(7):
        part = recent[:, [i for i in range(recent.shape[1]) if (i + offset) % 7 == d]]
        n = np.sum(~np.isnan(part), axis=1)
        total = np.nansum(part, axis=1)
        index[:, d] = np.where(base > 0, (total + 2 * base) / np.maximum((n + 2) * base, 1e-12), 1.0)

    weights = 0.9 ** np.arange(hist.shape[1])[::-1]
    known = ~np.isnan(hist)
    seasonal = index[:, np.arange(s) % 7]
    ewm = np.nansum(np.where(known, hist, 0) / seasonal.clip(0.05) * weights, 1) / np.maximum((known * weights).sum(1), 1e-12)

    season = index[:, (s + np.arange(horizon)) % 7]
    ones = np.ones((1, horizon))
    return {
        "mean28": level[:, None] * ones, "mean7": mean7[:, None] * ones,
        "weekday": level[:, None] * season, "ewm": ewm[:, None] * season,
    }


def _features(y: np.ndarray, s: int, horizon: int, day0: int) -> tuple[np.ndarray, np.ndarray]:
    """s-kun boshida ma'lum bo'lgan belgilar: (P, H, F) va daraja (P)."""
    stats = _stats(y, s, horizon)
    level = stats["mean28"][:, 0]
    scale = np.maximum(level, 1e-12)[:, None]
    p, steps = len(y), np.arange(horizon)
    prev = _nanmean(y[:, max(0, s - 14):max(0, s - 7)], 1)
    std = np.nan_to_num(np.sqrt(_nanmean((y[:, max(0, s - 28):s] - level[:, None]) ** 2, 1)))
    # Nishon bilan bir xil hafta kunining ma'lum bo'lgan oxirgi qiymati
    last_same = np.nan_to_num(y[:, s + steps - 7 * (steps // 7 + 1)])
    month_day = (day0 + s + steps) % 30.44 / 30.44 * 2 * np.pi
    wide = lambda v: np.repeat(np.asarray(v)[:, None], horizon, 1)
    tall = lambda v: np.repeat(np.asarray(v, float)[None, :], p, 0)
    columns = [
        stats["weekday"] / scale, stats["ewm"] / scale, stats["mean7"] / scale, last_same / scale,
        wide(prev) / scale, wide(std) / scale, wide(np.log1p(level)), tall(steps),
        tall(np.sin(month_day)), tall(np.cos(month_day)),
    ] + [tall((s + steps) % 7 == d) for d in range(7)]
    return np.stack(columns, -1).clip(-20, 20), level


class _Table:
    """Barcha boshlang'ich kunlar uchun belgilar; har sinovda faqat o'sha kungacha bo'lgan nishonlar olinadi."""

    def __init__(self, y: np.ndarray, horizon: int, day0: int):
        p, d = y.shape
        origins = np.arange(MIN_TRAIN, d)
        step = max(1, int(np.ceil(len(origins) * p * horizon / MAX_ROWS)))
        xs, ts, ws, js = [], [], [], []
        for s in origins[::-1][::step]:
            x, level = _features(y, s, horizon, day0)
            h = min(horizon, d - s)
            target = y[:, s:s + h]
            ok = ~np.isnan(target) & (level[:, None] > 0)
            xs.append(x[:, :h][ok])
            ts.append((target / np.maximum(level, 1e-12)[:, None])[ok].clip(0, 10))
            ws.append(np.repeat(level[:, None], h, 1)[ok])
            js.append(np.repeat(np.arange(s, s + h)[None, :], p, 0)[ok])
        self.x, self.t, self.w, self.j = (np.concatenate(v) if v else np.empty(0) for v in (xs, ts, ws, js))

    def fit(self, name: str, end: int):
        """Nishoni end-kundan oldin bo'lgan qatorlarda o'rgatadi (kelajak sizib kirmaydi)."""
        keep = self.j < end
        if keep.sum() < 100:
            return None
        if name == "ridge":
            from sklearn.linear_model import Ridge
            from sklearn.pipeline import make_pipeline
            from sklearn.preprocessing import StandardScaler
            model = make_pipeline(StandardScaler(), Ridge(alpha=30.0))
            return model.fit(self.x[keep], self.t[keep], ridge__sample_weight=self.w[keep] / self.w[keep].mean())
        from sklearn.ensemble import HistGradientBoostingRegressor
        model = HistGradientBoostingRegressor(
            loss="poisson", learning_rate=0.05, max_iter=120, max_leaf_nodes=8,
            min_samples_leaf=20, l2_regularization=5.0, early_stopping=False, random_state=0,
        )
        return model.fit(self.x[keep], self.t[keep], sample_weight=self.w[keep] / self.w[keep].mean())


def _ml(model, y: np.ndarray, s: int, horizon: int, day0: int) -> np.ndarray:
    x, level = _features(y, s, horizon, day0)
    return model.predict(x.reshape(-1, x.shape[-1])).reshape(len(y), horizon).clip(0) * level[:, None]


def forecast(y: np.ndarray, horizon: int, day0: int = 0, by_total: bool = False) -> Forecast:
    """day0 — birinchi ustunning kun raqami. by_total — xato kunlik emas, davr yig'indisi bo'yicha o'lchanadi."""
    y = np.asarray(y, float)
    d = y.shape[1]
    level = _nanmean(y[:, -28:], 1)
    room = d - horizon - MIN_TRAIN
    if room < 0:
        name = "mean28"
        return Forecast(_stats(y, d, horizon)[name], name, None, None, level, 0)

    spacing = max(1, min(7, room // (MAX_FOLDS - 1)))
    folds = [t for t in (d - horizon - spacing * k for k in range(MAX_FOLDS)) if t >= MIN_TRAIN][::-1]
    use_ml = sum(t >= ML_MIN_TRAIN for t in folds) >= 2
    if use_ml:
        # Hamma model bir xil kunlarda solishtirilishi kerak
        folds = [t for t in folds if t >= ML_MIN_TRAIN]
        table = _Table(y, horizon, day0)

    errors: dict[str, list[float]] = {}
    residuals: dict[str, list[np.ndarray]] = {}
    actuals = []
    for t in folds:
        truth = y[:, t:t + horizon]
        preds = _stats(y, t, horizon)
        if use_ml:
            for name in ML:
                model = table.fit(name, t)
                if model is not None:
                    preds[name] = _ml(model, y, t, horizon, day0)
        known = ~np.isnan(truth)
        scale = np.maximum(_nanmean(y[:, max(0, t - 28):t], 1), 1e-12)[:, None]
        actuals.append(float(np.nansum(truth)))
        for name, pred in preds.items():
            diff = np.where(known, truth - pred, 0.0)
            err = np.abs(diff.sum(1)).sum() if by_total else np.abs(diff).sum()
            errors.setdefault(name, []).append(float(err))
            residuals.setdefault(name, []).append((np.abs(diff) / scale)[known])

    names = [n for n in errors if len(errors[n]) == len(folds)]
    best = min(names, key=lambda n: sum(errors[n]))

    # Halol xato: har sinovda model faqat oldingi sinovlarga qarab tanlanadi
    honest, used = 0.0, []
    for i in range(len(folds)):
        pick = min(names, key=lambda n: sum(errors[n][:i])) if i else "mean28"
        honest += errors[pick][i]
        used.append(residuals[pick][i])
    total = sum(actuals)

    pred = None
    if best in ML:
        model = table.fit(best, d)
        pred = _ml(model, y, d, horizon, day0) if model is not None else None
    if pred is None:
        best = min((n for n in names if n not in ML), key=lambda n: sum(errors[n])) if best in ML else best
        pred = _stats(y, d, horizon)[best]
    return Forecast(
        pred, best, honest / total if total > 0 else None,
        float(np.quantile(np.concatenate(used), 0.8)), level, len(folds),
    )
