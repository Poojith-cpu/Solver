#!/usr/bin/env python3
"""Solver, the Python edition.

This is a complete offline maths app: arithmetic, algebra, factoring,
calculus, matrices, school word problems, a formula shelf, and a saved
history. It uses only the Python standard library plus SymPy.

    python3 solver.py             # terminal app
    python3 solver.py --serve     # page on http://127.0.0.1:8765
    python3 solver.py --test      # check the sums
"""

from __future__ import annotations

import ast
import json
import re
from dataclasses import dataclass, field
from fractions import Fraction
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Callable
from urllib.parse import urlparse

import sympy as sp
from sympy.parsing.sympy_parser import (
    convert_xor,
    implicit_multiplication_application,
    parse_expr,
    standard_transformations,
)

ROOT = Path(__file__).resolve().parent
HISTORY_PATH = ROOT / "solver_history.json"
TRANSFORMS = standard_transformations + (
    implicit_multiplication_application,
    convert_xor,
)
BANNED = ("__", "import", "lambda", "exec", "eval", "open(", "os.", "sys.", "subprocess")
PEOPLE = r"people|persons|person|workers|worker|men|man|women|woman|boys|boy|girls|girl"
TIMES = r"weeks|week|days|day|hours|hour|hrs|hr|minutes|minute|mins|min|seconds|second|secs|sec"
TO_HOURS = {
    "second": Fraction(1, 3600),
    "minute": Fraction(1, 60),
    "hour": Fraction(1),
    "day": Fraction(24),
    "week": Fraction(168),
}
REL = re.compile(r"(<=|>=|!=|=|<|>)")


@dataclass
class Step:
    title: str
    detail: str


@dataclass
class Answer:
    ok: bool
    given: str = ""
    goal: str = ""
    rule: str = ""
    steps: list[Step] = field(default_factory=list)
    answer: str = ""
    check: str = ""
    error: str = ""

    def as_dict(self) -> dict:
        return {
            "ok": self.ok,
            "given": self.given,
            "goal": self.goal,
            "rule": self.rule,
            "steps": [{"title": step.title, "detail": step.detail} for step in self.steps],
            "answer": self.answer,
            "check": self.check,
            "error": self.error,
        }


def fail(message: str) -> Answer:
    return Answer(ok=False, error=message)


def done(given: str, goal: str, rule: str, steps: list[Step], answer: str, check: str = "") -> Answer:
    return Answer(True, given, goal, rule, steps, answer, check)


def show(expr: sp.Expr) -> str:
    expr = sp.simplify(expr)
    if expr is sp.zoo or expr.has(sp.zoo):
        return "undefined"
    if getattr(expr, "is_Rational", False):
        return str(sp.together(expr))
    text = str(expr)
    return re.sub(r"\bE\b", "e", text.replace("**", "^"))


def frac(raw: str) -> Fraction:
    raw = raw.strip()
    if "." in raw:
        whole, dots = raw.split(".", 1)
        den = 10 ** len(dots)
        return Fraction(int(whole or "0") * den + int(dots), den)
    return Fraction(int(raw))


def ftext(value: Fraction) -> str:
    value = Fraction(value)
    if value.denominator == 1:
        return str(value.numerator)
    return f"{value.numerator}/{value.denominator}"


def plural(noun: str, value: Fraction) -> str:
    name = canonical_unit(noun)
    if value == 1:
        return name
    if name == "person":
        return "people"
    if name == "man":
        return "men"
    if name == "woman":
        return "women"
    if len(name) > 1 and name.endswith("y") and name[-2] not in "aeiou":
        return name[:-1] + "ies"
    return name + "s"


def canonical_unit(noun: str) -> str:
    word = noun.lower()
    if word.startswith("sec"):
        return "second"
    if word.startswith("min"):
        return "minute"
    if word.startswith("hr") or word.startswith("hour"):
        return "hour"
    if word.startswith("day"):
        return "day"
    if word.startswith("week"):
        return "week"
    if word in {"man", "men"}:
        return "man"
    if word in {"woman", "women"}:
        return "woman"
    if word in {"person", "persons", "people"}:
        return "person"
    return word.rstrip("s") if word.endswith("s") else word


def guard(text: str) -> str | None:
    lowered = text.lower()
    if any(token in lowered for token in BANNED):
        return "That input is not a maths expression."
    if len(text) > 2000:
        return "That problem is too long."
    return None


def clean_math(raw: str, angle: str) -> str:
    text = raw.strip()
    text = (
        text.replace("×", "*")
        .replace("÷", "/")
        .replace("−", "-")
        .replace("–", "-")
        .replace("π", "pi")
        .replace("√", "sqrt")
        .replace("²", "^2")
        .replace("³", "^3")
    )
    text = text.replace("√", "sqrt")
    text = re.sub(r"sqrt(?!\s*\()\s*([A-Za-z0-9.]+)", r"sqrt(\1)", text)
    text = re.sub(r"(\d+)!", r"factorial(\1)", text)
    text = re.sub(r"(\([^()]+\))!", r"factorial\1", text)
    if angle == "deg":
        for name in ("sin", "cos", "tan"):
            text = re.sub(rf"(?<![A-Za-z]){name}\s*\(", f"{name}d(", text)
    return text


def locals_for(angle: str) -> dict:
    common = {
        "log": sp.log,
        "ln": sp.log,
        "log10": lambda value: sp.log(value, 10),
        "abs": sp.Abs,
        "Abs": sp.Abs,
        "factorial": sp.factorial,
        "sqrt": sp.sqrt,
        "pi": sp.pi,
        "e": sp.E,
        "E": sp.E,
    }
    if angle == "deg":
        common.update(
            {
                "sind": lambda value: sp.sin(value * sp.pi / 180),
                "cosd": lambda value: sp.cos(value * sp.pi / 180),
                "tand": lambda value: sp.tan(value * sp.pi / 180),
            }
        )
    return common


def parse_math(raw: str, angle: str = "rad", evaluate: bool = True) -> sp.Expr:
    problem = guard(raw)
    if problem:
        raise ValueError(problem)
    text = clean_math(raw, angle)
    if not text:
        raise ValueError("Type a problem first.")
    expr = parse_expr(text, local_dict=locals_for(angle), transformations=TRANSFORMS, evaluate=evaluate)
    if not isinstance(expr, sp.Expr):
        raise ValueError("That did not parse as a maths expression.")
    return expr


def split_relation(raw: str) -> tuple[str, str, str] | None:
    match = REL.search(raw)
    if not match:
        return None
    left, op, right = raw[: match.start()], match.group(1), raw[match.end() :]
    if not left.strip() or not right.strip():
        return None
    return left, op, right


def as_school(expr: sp.Expr) -> sp.Expr:
    mapping = {symbol: sp.Symbol(symbol.name, real=True) for symbol in expr.free_symbols}
    return expr.subs(mapping)


def pick_symbol(expr: sp.Expr, preferred: str) -> sp.Symbol:
    name = (preferred or "x").strip() or "x"
    for symbol in expr.free_symbols:
        if symbol.name == name:
            return symbol
    symbols = sorted(expr.free_symbols, key=lambda item: item.name)
    if symbols:
        return symbols[0]
    return sp.Symbol(name, real=True)


def exclusion_note(left: sp.Expr, right: sp.Expr, symbol: sp.Symbol) -> str:
    excluded: list[str] = []
    for side in (left, right):
        for node in sp.preorder_traversal(side):
            if not isinstance(node, sp.Pow) or not getattr(node.exp, "is_real", False) or node.exp >= 0:
                continue
            if not node.base.free_symbols:
                continue
            for root in sp.solve(node.base, symbol):
                excluded.append(f"{symbol} ≠ {show(root)}")
    unique = list(dict.fromkeys(excluded))
    if not unique:
        return "Both sides match for every value of the letter."
    return "Both sides match wherever it is defined. Exclude " + ", ".join(unique) + "."


def relate(op: str, left: sp.Expr, right: sp.Expr) -> sp.Expr:
    table = {"=": sp.Eq, "<": sp.Lt, ">": sp.Gt, "<=": sp.Le, ">=": sp.Ge, "!=": sp.Ne}
    return table[op](left, right)


def solve_math(mode: str, raw: str, variable: str, angle: str, lower: str, upper: str) -> Answer:
    relation = split_relation(raw)
    if mode == "calculate":
        return solve_calculate(raw, angle, relation)
    if mode == "simplify":
        expr = parse_math(raw, angle)
        result = sp.simplify(expr)
        return done(
            raw.strip(),
            "Write the expression in a shorter exact form.",
            "Use identities and collect like terms.",
            [Step("Simplify", f"{show(expr)} simplifies to {show(result)}.")],
            show(result),
            "The simplified form is still equal to the original expression.",
        )
    if mode == "expand":
        expr = parse_math(raw, angle)
        result = sp.expand(expr)
        return done(
            raw.strip(),
            "Open the brackets and collect like terms.",
            "Distribute multiplication over addition.",
            [Step("Expand", f"{show(expr)} expands to {show(result)}.")],
            show(result),
        )
    if mode == "factor":
        return solve_factor(raw, angle)
    if mode == "derivative":
        expr = parse_math(raw, angle)
        symbol = pick_symbol(expr, variable)
        result = sp.diff(expr, symbol)
        return done(
            raw.strip(),
            f"Differentiate with respect to {symbol}.",
            "Power rule: the derivative of x^n is n x^(n-1). Sums and products use the matching rules.",
            [Step("Differentiate", f"d/d{symbol} ({show(expr)}) = {show(result)}.")],
            show(result),
        )
    if mode == "integral":
        return solve_integral(raw, variable, angle, lower, upper)
    if mode == "solve":
        pieces = split_equations(raw)
        if pieces:
            return solve_system(pieces, variable, angle)
        return solve_equation(raw, variable, angle, relation)
    raise ValueError(f"Unknown mode: {mode}")


def solve_calculate(raw: str, angle: str, relation: tuple[str, str, str] | None) -> Answer:
    if relation:
        left = parse_math(relation[0], angle)
        right = parse_math(relation[2], angle)
        same = sp.simplify(left - right) == 0
        if same:
            note = domain_note(left, right, pick_symbol(left - right, "x")) if (left - right).free_symbols or left.free_symbols else "Both sides are the same number."
            return done(
                raw.strip(),
                "Check whether the two sides are equal.",
                "Evaluate each side, then compare.",
                [Step("Compare", f"Left side is {show(left)}. Right side is {show(right)}.")],
                "True",
                note,
            )
        return done(
            raw.strip(),
            "Check whether the two sides are equal.",
            "Evaluate each side, then compare.",
            [Step("Compare", f"{show(left)} is not the same as {show(right)}.")],
            "False",
            f"{show(left)} ≠ {show(right)}",
        )
    expr = parse_math(raw, angle)
    if expr.has(sp.zoo) or expr is sp.zoo:
        return done(raw.strip(), "Find the value.", "Tangent is sine divided by cosine.", [Step("Evaluate", "Cosine of this angle is 0, so tangent is undefined.")], "undefined")
    value = sp.simplify(expr)
    if value is sp.zoo or value.has(sp.zoo):
        return done(raw.strip(), "Find the value.", "A zero denominator makes the value undefined.", [Step("Evaluate", "The expression is undefined.")], "undefined")
    check = ""
    if not value.free_symbols:
        numeric = value.evalf(10)
        if numeric.is_real:
            check = f"Decimal check: {numeric}"
    return done(
        raw.strip(),
        "Find the exact value.",
        "Use fraction, power, root, and trig rules. Fractions stay exact.",
        [Step("Evaluate", f"{raw.strip()} = {show(value)}.")],
        show(value),
        check,
    )


def solve_factor(raw: str, angle: str) -> Answer:
    text = raw.strip()
    if re.fullmatch(r"-?\d+", text):
        number = int(text)
        if number == 0:
            return fail("Zero does not have a prime factorisation.")
        pieces = sp.factorint(abs(number))
        shown = " × ".join(f"{base}^{power}" if power > 1 else str(base) for base, power in sorted(pieces.items()))
        if number < 0:
            shown = "− " + shown
        return done(
            text,
            "Write the integer as a product of primes.",
            "Keep dividing by the smallest prime that fits.",
            [Step("Prime factors", shown or str(number))],
            shown,
            f"The factors multiply back to {number}.",
        )
    expr = parse_math(text, angle)
    result = sp.factor(expr)
    return done(
        text,
        "Factor the expression.",
        "Look for a common factor, a difference of squares, a quadratic, or a rational root.",
        [Step("Factor", f"{show(expr)} = {show(result)}.")],
        show(result),
        "Expanding the factors returns the original expression.",
    )


def solve_integral(raw: str, variable: str, angle: str, lower: str, upper: str) -> Answer:
    expr = parse_math(raw, angle)
    symbol = pick_symbol(expr, variable)
    if lower.strip() or upper.strip():
        if not lower.strip() or not upper.strip():
            return fail("A definite integral needs both a lower and an upper bound.")
        a = parse_math(lower, angle)
        b = parse_math(upper, angle)
        result = sp.integrate(expr, (symbol, a, b))
        return done(
            raw.strip(),
            f"Integrate from {show(a)} to {show(b)}.",
            "Find an antiderivative, then subtract its value at the lower bound from its value at the upper bound.",
            [Step("Definite integral", f"∫ {show(expr)} d{symbol} from {show(a)} to {show(b)} = {show(result)}.")],
            show(result),
        )
    result = sp.integrate(expr, symbol)
    return done(
        raw.strip(),
        f"Find the indefinite integral with respect to {symbol}.",
        "Reverse the power rule, then add the constant C.",
        [Step("Integrate", f"∫ {show(expr)} d{symbol} = {show(result)} + C.")],
        f"{show(result)} + C",
    )


def split_equations(raw: str) -> list[str] | None:
    parts = [part.strip() for part in re.split(r",|;|\n|\band\b", raw) if part.strip()]
    if len(parts) >= 2 and all("=" in part for part in parts):
        return parts
    return None


def solve_system(pieces: list[str], variable: str, angle: str) -> Answer:
    equations = []
    symbols: set[sp.Symbol] = set()
    for piece in pieces:
        relation = split_relation(piece)
        if relation is None or relation[1] != "=":
            return fail("Each equation in a system needs one equals sign.")
        left = as_school(parse_math(relation[0], angle))
        right = as_school(parse_math(relation[2], angle))
        equations.append(sp.Eq(left, right))
        symbols.update((left - right).free_symbols)
    ordered = sorted(symbols, key=lambda item: (item.name != (variable or "x"), item.name))
    solutions = sp.solve(equations, ordered, dict=True)
    if not solutions:
        return done(", ".join(pieces), "Solve the system.", "Use substitution or elimination.", [Step("Solve", "No solution.")], "No solution")
    lines = [", ".join(f"{name} = {show(value)}" for name, value in item.items()) for item in solutions]
    return done(
        ", ".join(pieces),
        "Solve for every letter.",
        "Substitution or elimination.",
        [Step("Solution", line) for line in lines],
        "; ".join(lines),
    )


def solve_equation(raw: str, variable: str, angle: str, relation: tuple[str, str, str] | None) -> Answer:
    if relation is None:
        expr = parse_math(raw, angle)
        if not expr.free_symbols:
            return solve_calculate(raw, angle, None)
        return fail("This is an expression, not an equation. Add an equals sign, such as 2*x + 3 = 11, or use Calculate.")
    left_text, op, right_text = relation
    left = as_school(parse_math(left_text, angle))
    right = as_school(parse_math(right_text, angle))
    symbol = pick_symbol(left - right, variable)
    if op == "=" and sp.simplify(left - right) == 0:
        try:
            raw_left = parse_math(left_text, angle, evaluate=False)
            raw_right = parse_math(right_text, angle, evaluate=False)
            note = exclusion_note(raw_left, raw_right, pick_symbol(raw_left + raw_right, variable))
            has_letter = bool(raw_left.free_symbols or raw_right.free_symbols)
        except Exception:
            note = "Both sides match for every value of the letter."
            has_letter = bool(left.free_symbols or right.free_symbols)
        kind = "There are infinitely many solutions. " + note if has_letter else "This statement is true."
        return done(
            raw.strip(),
            "Decide whether the equation is an identity.",
            "If the two sides simplify to the same expression, the equation is true wherever it is defined.",
            [Step("Compare the sides", note)],
            kind,
            note,
        )
    statement = relate(op, left, right)
    if op == "=":
        return solve_equality(raw, left, right, symbol)
    result = sp.reduce_inequalities(statement, symbol)
    return done(
        raw.strip(),
        f"Find the values of {symbol} that make the inequality true.",
        "Keep the inequality sign unless you multiply or divide by a negative number.",
        [Step("Solve the inequality", show(result))],
        show(result),
    )


def solve_equality(raw: str, left: sp.Expr, right: sp.Expr, symbol: sp.Symbol) -> Answer:
    equation = sp.Eq(left, right)
    others = [item for item in (left - right).free_symbols if item != symbol]
    if others:
        solutions = sp.solve(equation, [symbol, *others], dict=True)
        if not solutions:
            return done(raw.strip(), "Solve the system.", "Use elimination or substitution.", [Step("Solve", "No solution.")], "No solution")
        lines = []
        for item in solutions:
            lines.append(", ".join(f"{name} = {show(value)}" for name, value in item.items()))
        return done(
            raw.strip(),
            "Solve for every letter.",
            "Substitution or elimination. Separate two equations with a comma.",
            [Step("Solution", line) for line in lines],
            "; ".join(lines),
        )
    difference = sp.expand(left - right)
    polynomial = None
    try:
        polynomial = sp.Poly(sp.together(difference).as_numer_expr() if hasattr(sp.together(difference), "as_numer_expr") else difference, symbol)
    except (sp.PolynomialError, sp.GeneratorsNeeded):
        polynomial = None
    if polynomial is not None and polynomial.total_degree() == 1:
        coeff = sp.simplify(polynomial.coeff_monomial(symbol))
        constant = sp.simplify(polynomial.coeff_monomial(1))
        if coeff == 0:
            return done(raw.strip(), f"Solve for {symbol}.", "A linear equation has the form ax + b = 0.", [Step("Look at the letter", "The letter cancelled, so this is not a linear equation.")], "No solution")
        value = sp.simplify(-constant / coeff)
        return done(
            raw.strip(),
            f"Solve for {symbol}.",
            f"{symbol} = −(constant) / (coefficient).",
            [
                Step("Write it as ax + b = 0", f"{show(coeff)} {symbol} + ({show(constant)}) = 0."),
                Step("Divide", f"{symbol} = −({show(constant)}) / ({show(coeff)}) = {show(value)}."),
            ],
            f"{symbol} = {show(value)}",
            f"Check: putting {show(value)} back makes both sides {show(left.subs(symbol, value))}.",
        )
    if polynomial is not None and polynomial.total_degree() == 2:
        a = sp.simplify(polynomial.coeff_monomial(symbol**2))
        b = sp.simplify(polynomial.coeff_monomial(symbol))
        c = sp.simplify(polynomial.coeff_monomial(1))
        discriminant = sp.simplify(b**2 - 4 * a * c)
        roots = sp.solve(equation, symbol)
        shown = ", ".join(f"{symbol} = {show(root)}" for root in roots) or "No real or complex root was found."
        return done(
            raw.strip(),
            f"Solve the quadratic for {symbol}.",
            f"{symbol} = (−b ± sqrt(b² − 4ac)) / (2a).",
            [
                Step("Read a, b, and c", f"a = {show(a)}, b = {show(b)}, c = {show(c)}."),
                Step("Discriminant", f"b² − 4ac = {show(discriminant)}."),
                Step("Apply the formula", shown),
            ],
            shown,
            "Each root satisfies the original equation." if roots else "",
        )
    roots = sp.solve(equation, symbol)
    if not roots:
        return done(
            raw.strip(),
            f"Solve for {symbol}.",
            "Rewrite the equation so one side is zero, then solve.",
            [Step("Solve", "There is no solution in the numbers this equation uses.")],
            "No solution",
        )
    shown = ", ".join(f"{symbol} = {show(root)}" for root in roots)
    return done(
        raw.strip(),
        f"Solve for {symbol}.",
        "Use inverse operations: a root, a power, a log, or a trig function undoes the matching operation.",
        [Step("Solve", shown)],
        shown,
        "Substitute each value back into the original equation to reject any extra root.",
    )


def solve_matrix(raw: str, second: str, operation: str) -> Answer:
    matrix = read_matrix(raw)
    names = {
        "det": "determinant",
        "inv": "inverse",
        "transpose": "transpose",
        "trace": "trace",
        "add": "sum",
        "multiply": "product",
    }
    if operation in {"add", "multiply"}:
        other = read_matrix(second)
        if operation == "add":
            if matrix.shape != other.shape:
                return fail("Add only works when both matrices have the same shape.")
            result = matrix + other
        else:
            if matrix.cols != other.rows:
                return fail("To multiply, the columns of the first matrix must match the rows of the second.")
            result = matrix * other
        return done(
            raw.strip(),
            f"Find the {names[operation]} of the two matrices.",
            "Add entry by entry, or multiply row by column.",
            [Step(names[operation].title(), show_matrix(result))],
            show_matrix(result),
        )
    if operation == "det":
        if not matrix.is_square:
            return fail("A determinant needs a square matrix.")
        value = sp.simplify(matrix.det())
        return done(raw.strip(), "Find the determinant.", "For a 2×2 matrix [[a, b], [c, d]], the determinant is ad − bc.", [Step("Determinant", show(value))], show(value))
    if operation == "trace":
        if not matrix.is_square:
            return fail("A trace needs a square matrix.")
        return done(raw.strip(), "Add the main diagonal.", "The trace is the sum of the entries from the top left to the bottom right.", [Step("Trace", show(matrix.trace()))], show(matrix.trace()))
    if operation == "transpose":
        result = matrix.T
        return done(raw.strip(), "Swap rows and columns.", "The entry in row i, column j moves to row j, column i.", [Step("Transpose", show_matrix(result))], show_matrix(result))
    if operation == "inv":
        if not matrix.is_square:
            return fail("Only a square matrix can have an inverse.")
        if matrix.det() == 0:
            return fail("This matrix has no inverse because its determinant is 0.")
        result = sp.simplify(matrix.inv())
        return done(
            raw.strip(),
            "Find the inverse matrix.",
            "The inverse is the matrix which multiplies back to the identity.",
            [Step("Inverse", show_matrix(result))],
            show_matrix(result),
            "The product with the original matrix is the identity.",
        )
    return fail("Choose a matrix operation.")


def read_matrix(raw: str) -> sp.Matrix:
    text = raw.strip()
    if not text:
        raise ValueError("Type a matrix such as [[1, 2], [3, 4]].")
    if guard(text):
        raise ValueError(guard(text))
    try:
        data = ast.literal_eval(text)
    except (SyntaxError, ValueError) as exc:
        raise ValueError("A matrix must look like [[1, 2], [3, 4]].") from exc
    if not isinstance(data, list) or not data or not all(isinstance(row, list) and row for row in data):
        raise ValueError("A matrix needs at least one row of numbers.")
    width = len(data[0])
    if any(len(row) != width for row in data):
        raise ValueError("Every row must have the same number of entries.")
    return sp.Matrix([[sp.nsimplify(entry) for entry in row] for row in data])


def show_matrix(matrix: sp.Matrix) -> str:
    rows = []
    for i in range(matrix.rows):
        rows.append("[" + ", ".join(show(matrix[i, j]) for j in range(matrix.cols)) + "]")
    return "[" + ", ".join(rows) + "]"


def solve_word(raw: str) -> Answer | None:
    text = raw.strip()
    if not re.search(r"[A-Za-z]", text) or len(text) < 8:
        return None
    return (
        solve_percent(text)
        or solve_ratio(text)
        or solve_profit(text)
        or solve_ages(text)
        or solve_speed(text)
        or solve_together(text)
        or solve_work(text)
    )


def solve_percent(text: str) -> Answer | None:
    of = re.search(r"(\d+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+(\d+(?:\.\d+)?)", text, re.I)
    if of:
        rate, base = frac(of.group(1)), frac(of.group(2))
        value = rate * base / 100
        return done(
            text,
            f"Find {ftext(rate)} percent of {ftext(base)}.",
            "A percent means that many hundredths.",
            [Step("Multiply", f"{ftext(rate)} / 100 × {ftext(base)} = {ftext(value)}.")],
            ftext(value),
            f"Check: {ftext(value)} is {ftext(rate)} hundredths of {ftext(base)}.",
        )
    change = re.search(r"(increase|decrease|increased|decreased)s?\s+(\d+(?:\.\d+)?)\s+by\s+(\d+(?:\.\d+)?)\s*(?:%|percent)", text, re.I)
    flipped = re.search(r"(\d+(?:\.\d+)?)\s+(increased|decreased)\s+by\s+(\d+(?:\.\d+)?)\s*(?:%|percent)", text, re.I)
    match = change or flipped
    if not match:
        return None
    direction = -1 if "decrease" in match.group(0).lower() else 1
    if change:
        base, rate = frac(match.group(2)), frac(match.group(3))
    else:
        base, rate = frac(match.group(1)), frac(match.group(3))
    delta = base * rate / 100
    value = base - delta if direction < 0 else base + delta
    word = "Decrease" if direction < 0 else "Increase"
    return done(
        text,
        f"{word} {ftext(base)} by {ftext(rate)} percent.",
        "Find the percent of the starting number, then add it or subtract it.",
        [Step(word, f"{ftext(rate)}% of {ftext(base)} is {ftext(delta)}. The result is {ftext(value)}.")],
        ftext(value),
    )


def solve_ratio(text: str) -> Answer | None:
    match = re.search(r"(\d+(?:\.\d+)?)\D{0,24}ratio\s+(\d+)\s*(?::|to)\s*(\d+)", text, re.I)
    if not match:
        return None
    total, left, right = frac(match.group(1)), frac(match.group(2)), frac(match.group(3))
    parts = left + right
    if parts == 0:
        return fail("The ratio parts cannot add to zero.")
    a = total * left / parts
    b = total * right / parts
    return done(
        text,
        f"Share {ftext(total)} in the ratio {ftext(left)} : {ftext(right)}.",
        "Add the parts, then give each share that fraction of the total.",
        [
            Step("Add the parts", f"{ftext(left)} + {ftext(right)} = {ftext(parts)}."),
            Step("Shares", f"{ftext(total)} × {ftext(left)} / {ftext(parts)} = {ftext(a)}, and the other share is {ftext(b)}."),
        ],
        f"{ftext(a)} and {ftext(b)}",
        f"The shares add back to {ftext(a + b)}.",
    )


def solve_profit(text: str) -> Answer | None:
    match = re.search(
        r"(?:bought|buys|cost(?: price)?|cp)[^\d]{0,24}(\d+(?:\.\d+)?)[\s\S]{0,80}(?:sold|sells|selling(?: price)?|sp)[^\d]{0,24}(\d+(?:\.\d+)?)",
        text,
        re.I,
    )
    if not match:
        return None
    cost, selling = frac(match.group(1)), frac(match.group(2))
    if cost == 0:
        return fail("The cost price cannot be zero.")
    delta = selling - cost
    loss = delta < 0
    amount = -delta if loss else delta
    percent = amount * 100 / cost
    want_percent = bool(re.search(r"percent|%", text))
    label = "loss" if loss else "profit"
    answer = f"{ftext(percent)}%" if want_percent else ftext(amount)
    return done(
        text,
        f"Find the {label}" + (" percent." if want_percent else "."),
        f"{label} = selling price − cost price. Percent = change / cost × 100.",
        [
            Step(label.title(), f"The {label} is {ftext(amount)}."),
            Step("Percent", f"The {label} percent is {ftext(percent)}%."),
        ],
        answer,
    )


def solve_ages(text: str) -> Answer | None:
    total_match = re.search(r"\bsum\b[^\d]{0,40}(\d+)", text, re.I)
    if not total_match:
        return None
    total = frac(total_match.group(1))
    older = re.search(r"\b([A-Za-z]+)\s+is\s+(\d+)\s+years?\s+older\s+than\s+([A-Za-z]+)", text)
    if older:
        gap = frac(older.group(2))
        younger = (total - gap) / 2
        first = younger + gap
        return done(
            text,
            f"Find the ages of {older.group(1)} and {older.group(3)}.",
            "Older = younger + gap, and the two ages add to the given sum.",
            [Step("Solve", f"{older.group(3)} = ({ftext(total)} − {ftext(gap)}) / 2 = {ftext(younger)}.")],
            f"{older.group(1)} is {ftext(first)} and {older.group(3)} is {ftext(younger)}",
            f"The ages add to {ftext(first + younger)}.",
        )
    times = re.search(r"\b([A-Za-z]+)\s+is\s+(twice|thrice|\d+)\s+times?\s+as\s+old\s+as\s+([A-Za-z]+)", text, re.I)
    if not times:
        return None
    word = times.group(2).lower()
    factor = Fraction(2) if word == "twice" else Fraction(3) if word == "thrice" else frac(word)
    younger = total / (factor + 1)
    first = factor * younger
    return done(
        text,
        f"Find the ages of {times.group(1)} and {times.group(3)}.",
        "Write the older age as a multiple, then use the sum.",
        [Step("Solve", f"{times.group(3)} = {ftext(total)} / ({ftext(factor)} + 1) = {ftext(younger)}.")],
        f"{times.group(1)} is {ftext(first)} and {times.group(3)} is {ftext(younger)}",
        f"The ages add to {ftext(first + younger)}.",
    )


def solve_speed(text: str) -> Answer | None:
    if not re.search(r"\b(speed|travels?|covers?|how far|how long)\b", text, re.I):
        return None
    dist = re.search(r"(\d+(?:\.\d+)?)\s*(km|kilometers?|meters?|miles?|m)\b", text, re.I)
    dur = re.search(r"(\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b", text, re.I)
    spd = re.search(r"(\d+(?:\.\d+)?)\s*(km/h|kmph|m/s|mph)\b", text, re.I)
    asks_speed = bool(re.search(r"\bspeed\b", text, re.I))
    asks_time = bool(re.search(r"\bhow long\b|\bhow many\s+(hours|minutes|seconds)\b", text, re.I))
    asks_far = bool(re.search(r"\bhow far\b|\bdistance\b", text, re.I))
    if asks_speed and dist and dur and not spd:
        distance, time = frac(dist.group(1)), frac(dur.group(1))
        hours = time * TO_HOURS[canonical_unit(dur.group(2))]
        if hours == 0:
            return fail("Time cannot be zero.")
        unit = "m/s" if re.fullmatch(r"m|meters?", dist.group(2), re.I) else "mph" if "mile" in dist.group(2).lower() else "km/h"
        value = distance / (hours * 3600) if unit == "m/s" else distance / hours
        return done(
            text,
            "Find the speed.",
            "Speed = distance / time.",
            [Step("Divide", f"{ftext(distance)} ÷ {ftext(hours)} hours = {ftext(value)} {unit}.")],
            f"{ftext(value)} {unit}",
        )
    if asks_time and dist and spd:
        distance, speed = frac(dist.group(1)), frac(spd.group(1))
        if speed == 0:
            return fail("Speed cannot be zero.")
        hours = distance / speed
        return done(text, "Find the time.", "Time = distance / speed.", [Step("Divide", f"{ftext(distance)} ÷ {ftext(speed)} = {ftext(hours)} hours.")], f"{ftext(hours)} hours")
    if asks_far and dur and spd:
        time, speed = frac(dur.group(1)), frac(spd.group(1))
        hours = time * TO_HOURS[canonical_unit(dur.group(2))]
        distance = speed * hours
        return done(text, "Find the distance.", "Distance = speed × time.", [Step("Multiply", f"{ftext(speed)} × {ftext(hours)} = {ftext(distance)} km.")], f"{ftext(distance)} km")
    return None


def solve_together(text: str) -> Answer | None:
    if not re.search(r"\b(together|both|combined|fill|empty|empties|drain)\b", text, re.I):
        return None
    found = list(re.finditer(rf"(\d+(?:\.\d+)?)\s+({TIMES})\b", text, re.I))
    if len(found) < 2:
        return None
    rate = Fraction(0)
    notes = []
    for match in found[:2]:
        amount = frac(match.group(1))
        if amount == 0:
            return fail("A time in a pipes problem cannot be zero.")
        hours = amount * TO_HOURS[canonical_unit(match.group(2))]
        around = text[max(0, match.start() - 48) : match.start()].lower()
        negative = bool(re.search(r"empty|drain|leak|outlet", around))
        piece = Fraction(1) / hours
        rate = rate - piece if negative else rate + piece
        notes.append(("subtract" if negative else "add") + f" 1/{ftext(hours)} per hour")
    if rate <= 0:
        return fail("Those rates do not finish the job. The emptying is at least as fast as the filling.")
    hours = Fraction(1) / rate
    unit = canonical_unit(found[0].group(2))
    shown = hours / TO_HOURS[unit]
    word = plural(unit, shown)
    return done(
        text,
        f"Find how long the job takes when both work at once.",
        "Add the fraction of the job each one finishes in one hour. Subtract an emptying pipe.",
        [
            Step("Rates", "; ".join(notes) + f". Combined rate = {ftext(rate)} of the job per hour."),
            Step("Time", f"Time = 1 / {ftext(rate)} hours = {ftext(shown)} {word}."),
        ],
        f"{ftext(shown)} {word}",
    )


def solve_work(text: str) -> Answer | None:
    if not re.search(rf"\b({PEOPLE})\b", text, re.I) or not re.search(rf"\b({TIMES})\b", text, re.I):
        return None
    if re.search(r"\b(lunch|dinner|breakfast|meal)\b", text, re.I):
        return None
    if re.search(r"\b(together|both)\b", text, re.I):
        return None
    people = work_hits(text, PEOPLE)
    times = work_hits(text, TIMES)
    paired = pair_work(text, people, times)
    find_people = paired["find_people"] if paired else len(people) == 1 and len(times) == 2
    find_time = paired["find_people"] is False if paired else len(people) == 2 and len(times) == 1
    if not find_people and not find_time:
        return None
    if paired:
        given_people, given_time = paired["m1"], paired["d1"]
        other_people = paired["known_people"]
        other_time = paired["known_time"]
    else:
        given_time = times[0]
        given_people = people[0] if find_people else nearest(people, given_time["index"])
        other_time = None if find_time else next(hit for hit in times if hit is not given_time)
        other_people = None if find_people else next(hit for hit in people if hit is not given_people)
    m1 = frac(given_people["raw"])
    d1 = frac(given_time["raw"])
    known = frac((other_time if find_people else other_people)["raw"])
    if m1 <= 0 or d1 <= 0 or known <= 0:
        return fail("People and time in a work problem have to be greater than zero.")
    first_unit = canonical_unit(given_time["noun"])
    second_unit = canonical_unit(other_time["noun"]) if other_time else first_unit
    asked = re.search(rf"\bhow many\s+({TIMES})\b", text, re.I)
    answer_unit = canonical_unit(asked.group(1)) if asked else first_unit
    mixed = first_unit != (second_unit if find_people else answer_unit)
    work_d1 = d1 * TO_HOURS[first_unit] if mixed else d1
    work_known = known * TO_HOURS[second_unit] if mixed and find_people else known
    answer_hours = m1 * (d1 * TO_HOURS[first_unit] if mixed else d1) / (work_known if find_people else known)
    answer = answer_hours / TO_HOURS[answer_unit] if find_time and mixed else answer_hours
    people_noun = (given_people if find_people else other_people or given_people)["noun"]
    answer_text = f"{ftext(answer)} {plural(people_noun if find_people else answer_unit, answer)}"
    steps = [
        Step("Time and work", "For the same job, more people take less time. People stay paired with the time in the same clause."),
        Step("Read the numbers", f"{ftext(m1)} {plural(given_people['noun'], m1)} take {ftext(d1)} {plural(first_unit, d1)}."),
    ]
    if mixed:
        steps.append(Step("Use the same time unit", f"{ftext(d1)} {plural(first_unit, d1)} = {ftext(d1 * TO_HOURS[first_unit])} hours."))
    if find_people:
        steps.append(Step("Solve", f"M2 = M1 × D1 / D2 = {ftext(m1)} × {ftext(work_d1)} / {ftext(work_known)} = {ftext(answer)}."))
    else:
        steps.append(Step("Solve", f"D2 = M1 × D1 / M2 = {ftext(m1)} × {ftext(work_d1)} / {ftext(known)} = {ftext(answer)}."))
    check = m1 * work_d1
    return done(
        text,
        "Find the missing number of people or the missing time.",
        "M1 × D1 = M2 × D2.",
        steps,
        answer_text,
        f"Both products equal {ftext(check)}.",
    )


def work_hits(text: str, pattern: str) -> list[dict]:
    return [
        {"raw": match.group(1), "noun": match.group(2), "index": match.start()}
        for match in re.finditer(rf"(\d+(?:\.\d+)?)\s+({pattern})\b", text, re.I)
    ]


def pair_work(text: str, people: list[dict], times: list[dict]) -> dict | None:
    clauses = []
    start = 0
    for match in re.finditer(r",|;|\?|\bif\b|\bwhen\b|(?<!\d)\.(?!\d)", text, re.I):
        chunk = text[start : match.start()]
        if chunk.strip():
            clauses.append((start, match.start(), chunk))
        start = match.end()
    tail = text[start:]
    if tail.strip():
        clauses.append((start, len(text), tail))
    buckets = []
    for begin, end, chunk in clauses or [(0, len(text), text)]:
        buckets.append(
            {
                "text": chunk,
                "people": [hit for hit in people if begin <= hit["index"] < end],
                "times": [hit for hit in times if begin <= hit["index"] < end],
            }
        )
    known = next((bucket for bucket in buckets if len(bucket["people"]) == 1 and len(bucket["times"]) == 1 and not re.search(r"\bhow many\b", bucket["text"], re.I)), None)
    ask_time = next((bucket for bucket in buckets if re.search(r"\bhow many\b", bucket["text"], re.I) and len(bucket["people"]) == 1 and len(bucket["times"]) == 0), None)
    ask_people = next((bucket for bucket in buckets if re.search(r"\bhow many\b", bucket["text"], re.I) and len(bucket["times"]) == 1 and len(bucket["people"]) == 0), None)
    if known and ask_time:
        return {"m1": known["people"][0], "d1": known["times"][0], "known_people": ask_time["people"][0], "known_time": None, "find_people": False}
    if known and ask_people:
        return {"m1": known["people"][0], "d1": known["times"][0], "known_people": None, "known_time": ask_people["times"][0], "find_people": True}
    return None


def nearest(hits: list[dict], index: int) -> dict:
    return min(hits, key=lambda hit: abs(hit["index"] - index))


FormulaFn = Callable[[dict[str, str]], Answer]


def need(values: dict[str, str], key: str) -> Fraction:
    raw = values.get(key, "").strip()
    if not raw:
        raise ValueError(f"Type a number for {key}.")
    return frac(raw)


def formula_quadratic(values: dict[str, str]) -> Answer:
    a, b, c = need(values, "a"), need(values, "b"), need(values, "c")
    if a == 0:
        raise ValueError("a cannot be 0. That would not be a quadratic.")
    return solve_math("solve", f"({a})*x^2+({b})*x+({c})=0", "x", "rad", "", "")


def formula_product(values: dict[str, str]) -> Answer:
    left, right = need(values, "a"), need(values, "b")
    value = left * right
    return done("a × b", "Multiply the two numbers.", "Multiplication.", [Step("Multiply", f"{ftext(left)} × {ftext(right)} = {ftext(value)}.")], ftext(value))


def formula_pythagoras(values: dict[str, str]) -> Answer:
    a, b = need(values, "a"), need(values, "b")
    c = sp.sqrt(a * a + b * b)
    return done("a² + b² = c²", "Find the hypotenuse.", "Pythagoras: c = sqrt(a² + b²).", [Step("Square and add", f"{ftext(a)}² + {ftext(b)}² = {ftext(a * a + b * b)}.")], show(c))


def formula_circle(values: dict[str, str]) -> Answer:
    radius = need(values, "r")
    area = sp.pi * radius * radius
    return done("A = π r²", "Find the area of the circle.", "Area = π × radius².", [Step("Substitute", f"π × {ftext(radius)}².")], show(area))


def formula_probability(values: dict[str, str]) -> Answer:
    favourable, total = need(values, "favourable"), need(values, "total")
    if total == 0:
        raise ValueError("The total number of outcomes cannot be zero.")
    return done(
        "P = favourable / total",
        "Find the probability.",
        "Probability = favourable outcomes / total outcomes.",
        [Step("Divide", f"{ftext(favourable)} / {ftext(total)} = {ftext(favourable / total)}.")],
        ftext(favourable / total),
    )


def formula_choose(values: dict[str, str]) -> Answer:
    n, r = int(need(values, "n")), int(need(values, "r"))
    value = sp.binomial(n, r)
    return done("nCr", "Count the combinations.", "nCr = n! / (r! (n − r)!).", [Step("Calculate", f"{n}C{r} = {value}.")], str(value))


def formula_mean(values: dict[str, str]) -> Answer:
    raw = values.get("numbers", "").strip()
    if not raw:
        raise ValueError("Type numbers separated by commas.")
    numbers = [frac(piece) for piece in raw.split(",") if piece.strip()]
    if not numbers:
        raise ValueError("Type at least one number.")
    total = sum(numbers, Fraction(0))
    average = total / len(numbers)
    return done(
        "mean = sum / count",
        "Find the mean.",
        "Add the numbers, then divide by how many there are.",
        [Step("Average", f"Sum = {ftext(total)}. Count = {len(numbers)}. Mean = {ftext(average)}.")],
        ftext(average),
    )


FORMULAS: list[dict] = [
    {"id": "quad", "category": "Algebra", "name": "Quadratic formula", "rule": "x = (−b ± sqrt(b² − 4ac)) / (2a)", "fields": ["a", "b", "c"], "compute": formula_quadratic, "about": "Finds the roots of ax² + bx + c = 0."},
    {"id": "diff", "category": "Algebra", "name": "Difference of squares", "rule": "a² − b² = (a − b)(a + b)", "fields": ["a", "b"], "compute": lambda v: solve_math("factor", f"({need(v,'a')})^2-({need(v,'b')})^2", "x", "rad", "", ""), "about": "Factors the difference of two squares."},
    {"id": "work", "category": "Algebra", "name": "Time and work", "rule": "M1 × D1 = M2 × D2", "fields": ["m1", "d1", "m2"], "compute": lambda v: done("M1 D1 = M2 D2", "Find the missing time.", "M1 × D1 = M2 × D2.", [Step("Divide", f"D2 = {ftext(need(v,'m1'))} × {ftext(need(v,'d1'))} / {ftext(need(v,'m2'))}.")], ftext(need(v, "m1") * need(v, "d1") / need(v, "m2"))), "about": "Same job: more people take less time."},
    {"id": "slope", "category": "Algebra", "name": "Slope", "rule": "m = (y2 − y1) / (x2 − x1)", "fields": ["x1", "y1", "x2", "y2"], "compute": lambda v: done("slope", "Find the slope.", "Slope = rise / run.", [Step("Divide", ftext((need(v, "y2") - need(v, "y1")) / (need(v, "x2") - need(v, "x1"))))], ftext((need(v, "y2") - need(v, "y1")) / (need(v, "x2") - need(v, "x1")))), "about": "Slope between two points."},
    {"id": "pythagoras", "category": "Geometry", "name": "Pythagoras", "rule": "a² + b² = c²", "fields": ["a", "b"], "compute": formula_pythagoras, "about": "Finds the hypotenuse of a right triangle."},
    {"id": "circle", "category": "Geometry", "name": "Area of a circle", "rule": "A = π r²", "fields": ["r"], "compute": formula_circle, "about": "Area from the radius."},
    {"id": "triangle", "category": "Geometry", "name": "Area of a triangle", "rule": "A = base × height / 2", "fields": ["base", "height"], "compute": lambda v: done("triangle", "Find the area.", "Area = base × height / 2.", [Step("Multiply", ftext(need(v, "base") * need(v, "height") / 2))], ftext(need(v, "base") * need(v, "height") / 2)), "about": "Area of a triangle from base and height."},
    {"id": "sine", "category": "Trigonometry", "name": "Sine ratio", "rule": "sin θ = opposite / hypotenuse", "fields": ["opposite", "hypotenuse"], "compute": lambda v: done("sine", "Find sine.", "Sine = opposite / hypotenuse.", [Step("Divide", ftext(need(v, "opposite") / need(v, "hypotenuse")))], ftext(need(v, "opposite") / need(v, "hypotenuse"))), "about": "Sine of an angle in a right triangle."},
    {"id": "power", "category": "Calculus", "name": "Power rule", "rule": "d/dx x^n = n x^(n−1)", "fields": ["n"], "compute": lambda v: solve_math("derivative", f"x^({need(v,'n')})", "x", "rad", "", ""), "about": "Differentiates a power of x."},
    {"id": "integral", "category": "Calculus", "name": "Power rule for integrals", "rule": "∫ x^n dx = x^(n+1) / (n+1) + C", "fields": ["n"], "compute": lambda v: solve_math("integral", f"x^({need(v,'n')})", "x", "rad", "", ""), "about": "Integrates a power of x. n cannot be −1."},
    {"id": "ncr", "category": "Probability & Statistics", "name": "Combinations", "rule": "nCr = n! / (r! (n−r)!)", "fields": ["n", "r"], "compute": formula_choose, "about": "Ways to choose r items from n when order does not matter."},
    {"id": "mean", "category": "Probability & Statistics", "name": "Mean", "rule": "mean = sum / count", "fields": ["numbers"], "compute": formula_mean, "about": "Type the numbers separated by commas."},
    {"id": "chance", "category": "Probability & Statistics", "name": "Simple probability", "rule": "P = favourable / total", "fields": ["favourable", "total"], "compute": formula_probability, "about": "Chance of one equally likely outcome."},
]


def formula_by_id(formula_id: str) -> dict:
    for formula in FORMULAS:
        if formula["id"] == formula_id:
            return formula
    raise KeyError(formula_id)


def run_formula(formula_id: str, values: dict[str, str]) -> Answer:
    try:
        return formula_by_id(formula_id)["compute"](values)
    except ZeroDivisionError:
        return fail("Cannot divide by zero.")
    except Exception as exc:  # noqa: BLE001 — show the school-level reason
        return fail(str(exc) or "Could not calculate that formula.")


def solve_request(payload: dict) -> Answer:
    mode = str(payload.get("mode") or "calculate")
    raw = str(payload.get("input") or "")
    variable = str(payload.get("variable") or "x")
    angle = "deg" if payload.get("angle") == "deg" else "rad"
    try:
        if mode == "word":
            spoken = solve_word(raw)
            return spoken or fail(
                "This phone-style solver knows time and work, speed, profit and loss, percent, ratio, ages, and pipes. "
                "Try a sentence such as: If 6 men can complete a work in 10 days, how many days will 15 men take?"
            )
        if mode == "matrix":
            return solve_matrix(raw, str(payload.get("input2") or ""), str(payload.get("op") or "det"))
        if mode == "formula":
            return run_formula(str(payload.get("formula") or ""), payload.get("values") or {})
        return solve_math(mode, raw, variable, angle, str(payload.get("lower") or ""), str(payload.get("upper") or ""))
    except Exception as exc:  # noqa: BLE001 — return a readable reason instead of a stack trace
        text = str(exc).strip() or exc.__class__.__name__
        if "zoo" in text or "ComplexInfinity" in text:
            return done(raw, "Find the value.", "A zero denominator makes the value undefined.", [Step("Evaluate", "The value is undefined.")], "undefined")
        return fail(text.splitlines()[0][:300])


def load_history() -> list[dict]:
    if not HISTORY_PATH.exists():
        return []
    try:
        data = json.loads(HISTORY_PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return []
    return data if isinstance(data, list) else []


def save_history(entry: dict) -> list[dict]:
    items = [entry, *[item for item in load_history() if item.get("input") != entry.get("input") or item.get("mode") != entry.get("mode")]]
    items = items[:40]
    HISTORY_PATH.write_text(json.dumps(items, indent=2), encoding="utf-8")
    return items


def clear_history() -> None:
    HISTORY_PATH.write_text("[]", encoding="utf-8")


HELP = """
Solver has four parts.

Solve works out a sum on this computer.
  Calculate     numbers, fractions, powers, roots, logs, and sine, cosine, tangent.
                Degrees or radians. Example: 1/2 + 1/3, or sin(30) in degrees.
  Simplify      shorter exact form. Example: sin(x)^2 + cos(x)^2.
  Expand        open brackets. Example: (a+b)^2.
  Solve         equations and inequalities. Example: 2*x+3=11, x^2-5*x+6=0,
                sqrt(x)=4, 2^x=8, abs(x)=2. Two equations can be separated by a comma.
  Factor        polynomials and whole numbers. Example: x^2-5*x+6, or 84.
  Derivative    differentiate. Example: x^3+2*x.
  Integral      leave bounds empty for + C, or set both bounds.
  Matrix        det, inverse, transpose, trace, add, multiply. Example: [[1, 2], [3, 4]].
  Word problem  time and work, speed, profit and loss, percent, ratio, ages, and pipes.

Formulas plugs numbers into a saved rule: algebra, geometry, trigonometry,
calculus, and probability. The calculation stays on this computer.

History keeps the last 40 solved problems in solver_history.json.

Help is this page. A written school explanation is included with every answer:
Given, Goal, Rule, steps, the answer, and a check when one is possible.
""".strip()


def print_answer(answer: Answer) -> None:
    if not answer.ok:
        print(f"\nCould not solve that.\n{answer.error}\n")
        return
    print("\nGiven & Goal")
    print(f"  Given. {answer.given}")
    print(f"  Goal. {answer.goal}")
    print("\nFormula / Rule Used")
    print(f"  {answer.rule}")
    print("\nStep-by-step Solution")
    for index, step in enumerate(answer.steps, start=1):
        print(f"  {index}. {step.title}: {step.detail}")
    print("\nFinal Answer")
    print(f"  {answer.answer}")
    if answer.check:
        print(f"  Check. {answer.check}")
    print()


def remember(mode: str, raw: str, answer: Answer) -> None:
    if answer.ok:
        save_history({"mode": mode, "input": raw, "answer": answer.answer})


def command_line() -> None:
    print("Solver — Python edition. Type 'help' for every feature, or 'quit' to stop.\n")
    while True:
        mode = input("Mode [calculate/simplify/expand/solve/factor/derivative/integral/matrix/word/formula/history/help]: ").strip().lower()
        if mode in {"quit", "exit", "q"}:
            return
        if mode in {"help", "?"}:
            print(HELP + "\n")
            continue
        if mode == "history":
            items = load_history()
            if not items:
                print("No saved problems yet.\n")
                continue
            for index, item in enumerate(items, start=1):
                print(f"{index}. [{item.get('mode')}] {item.get('input')} → {item.get('answer')}")
            print()
            continue
        if mode == "formula":
            for index, formula in enumerate(FORMULAS, start=1):
                print(f"{index}. {formula['category']}: {formula['name']} — {formula['about']}")
            pick = input("Formula number: ").strip()
            if not pick.isdigit() or not 1 <= int(pick) <= len(FORMULAS):
                print("Choose a number from the list.\n")
                continue
            formula = FORMULAS[int(pick) - 1]
            values = {key: input(f"  {key}: ").strip() for key in formula["fields"]}
            answer = run_formula(formula["id"], values)
            print_answer(answer)
            remember("formula", formula["name"], answer)
            continue
        if mode not in {"calculate", "simplify", "expand", "solve", "factor", "derivative", "integral", "matrix", "word"}:
            print("Unknown mode.\n")
            continue
        raw = input("Problem: ")
        payload: dict = {"mode": mode, "input": raw, "variable": "x", "angle": "rad"}
        if mode == "calculate":
            unit = input("Angle [rad/deg] (rad): ").strip().lower()
            payload["angle"] = "deg" if unit == "deg" else "rad"
        if mode in {"derivative", "integral", "solve"}:
            payload["variable"] = input("Variable (x): ").strip() or "x"
        if mode == "integral":
            payload["lower"] = input("Lower bound (empty for + C): ")
            payload["upper"] = input("Upper bound: ") if payload["lower"].strip() else ""
        if mode == "matrix":
            payload["op"] = input("Operation [det/inv/transpose/trace/add/multiply]: ").strip() or "det"
            if payload["op"] in {"add", "multiply"}:
                payload["input2"] = input("Second matrix: ")
        answer = solve_request(payload)
        print_answer(answer)
        remember(mode, raw, answer)


PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Solver</title>
  <style>
    :root { color-scheme: dark; --bg:#07091a; --fg:#f6f3ff; --muted:#b7b2d4; --line:rgba(255,255,255,.25); }
    * { box-sizing: border-box; }
    body { margin:0; font-family: Georgia, "Iowan Old Style", serif; background:var(--bg); color:var(--fg); }
    main { max-width: 920px; margin: 0 auto; padding: 1rem 1rem 5rem; }
    h1 { font-style: italic; font-size: 2.4rem; margin: 0; }
    p { line-height: 1.45; }
    .glass { background: linear-gradient(145deg, rgba(255,255,255,.16), rgba(255,255,255,.05)); border: 1px solid var(--line); border-radius: 1.4rem; padding: 1rem; margin-top: 1rem; }
    label, .muted { color: var(--muted); font-family: system-ui, sans-serif; font-size: .95rem; }
    textarea, input, select, button { font: inherit; color: inherit; }
    textarea, input, select { width: 100%; border-radius: 1rem; border: 1px solid var(--line); background: rgba(255,255,255,.08); padding: .7rem .9rem; }
    textarea { min-height: 7rem; }
    .row { display: flex; gap: .5rem; flex-wrap: wrap; margin-top: .7rem; }
    button { border: 0; border-radius: 999px; padding: .75rem 1rem; background: var(--fg); color: #100e1c; font-family: system-ui, sans-serif; font-weight: 700; cursor: pointer; }
    button.ghost { background: transparent; color: var(--fg); border: 1px solid var(--line); }
    .chip { font-family: system-ui, sans-serif; }
    pre { white-space: pre-wrap; font-family: system-ui, sans-serif; }
    nav { position: sticky; bottom: .5rem; display: flex; gap: .3rem; }
    nav button { flex: 1; }
    nav button.on { outline: 2px solid #7dd3fc; }
  </style>
</head>
<body>
  <main>
    <h1>Solver</h1>
    <p class="muted">Python edition. Exact sums stay on this computer.</p>
    <section id="solve" class="glass">
      <div class="row">
        <select id="mode" aria-label="Mode">
          <option value="calculate">Calculate</option>
          <option value="simplify">Simplify</option>
          <option value="expand">Expand</option>
          <option value="solve">Solve</option>
          <option value="factor">Factor</option>
          <option value="derivative">Derivative</option>
          <option value="integral">Integral</option>
          <option value="matrix">Matrix</option>
          <option value="word">Word problem</option>
        </select>
        <select id="angle" aria-label="Angle unit"><option value="rad">Radians</option><option value="deg">Degrees</option></select>
      </div>
      <label class="row" for="problem">Problem</label>
      <textarea id="problem" placeholder="Try 2*x+3=11"></textarea>
      <div class="row">
        <input id="variable" aria-label="Variable" value="x" style="max-width:5rem" />
        <input id="lower" aria-label="Lower bound" placeholder="Lower" />
        <input id="upper" aria-label="Upper bound" placeholder="Upper" />
        <input id="second" aria-label="Second matrix" placeholder="Second matrix" />
      </div>
      <div class="row">
        <button id="go" type="button">Solve</button>
        <button id="keys" class="ghost" type="button">Insert example</button>
      </div>
    </section>
    <section id="formulas" class="glass" hidden>
      <h2>Formulas</h2>
      <div id="formula-list"></div>
    </section>
    <section id="history" class="glass" hidden>
      <h2>History</h2>
      <div id="history-list" class="muted">Nothing saved yet.</div>
      <button id="clear" class="ghost" type="button">Clear history</button>
    </section>
    <section id="help" class="glass" hidden><h2>Help</h2><pre id="help-text"></pre></section>
    <section id="out" class="glass" hidden><pre id="result"></pre></section>
    <nav class="glass" aria-label="Primary">
      <button type="button" data-tab="solve" class="on">Solve</button>
      <button type="button" data-tab="formulas">Formulas</button>
      <button type="button" data-tab="history">History</button>
      <button type="button" data-tab="help">Help</button>
    </nav>
  </main>
  <script>
    const $ = (id) => document.getElementById(id);
    const examples = ["1/2+1/3", "2*x+3=11", "x^2-5*x+6", "sin(30)", "[[1, 2], [3, 4]]"];
    let example = 0;
    $("keys").onclick = () => { $("problem").value = examples[example % examples.length]; example += 1; };
    document.querySelectorAll("nav button").forEach((button) => {
      button.onclick = async () => {
        document.querySelectorAll("nav button").forEach((item) => item.classList.remove("on"));
        button.classList.add("on");
        for (const id of ["solve", "formulas", "history", "help", "out"]) $(id).hidden = id !== button.dataset.tab && id !== "out";
        $("solve").hidden = button.dataset.tab !== "solve";
        if (button.dataset.tab === "help") $("help-text").textContent = await (await fetch("/api/help")).text();
        if (button.dataset.tab === "history") loadHistory();
        if (button.dataset.tab === "formulas") loadFormulas();
      };
    });
    function render(answer) {
      $("out").hidden = false;
      if (!answer.ok) { $("result").textContent = "Could not solve that.\\n" + answer.error; return; }
      const steps = answer.steps.map((step, index) => (index + 1) + ". " + step.title + ": " + step.detail).join("\\n");
      $("result").textContent = ["Given & Goal", "Given. " + answer.given, "Goal. " + answer.goal, "", "Formula / Rule Used", answer.rule, "", "Step-by-step Solution", steps, "", "Final Answer", answer.answer, answer.check ? "Check. " + answer.check : ""].filter(Boolean).join("\\n");
    }
    $("go").onclick = async () => {
      const body = { mode: $("mode").value, input: $("problem").value, variable: $("variable").value, angle: $("angle").value, lower: $("lower").value, upper: $("upper").value, input2: $("second").value, op: "det" };
      render(await (await fetch("/api/solve", { method: "POST", body: JSON.stringify(body) })).json());
    };
    async function loadHistory() {
      const items = await (await fetch("/api/history")).json();
      $("history-list").textContent = items.length ? items.map((item, index) => (index + 1) + ". [" + item.mode + "] " + item.input + " → " + item.answer).join("\\n") : "Nothing saved yet.";
    }
    $("clear").onclick = async () => { await fetch("/api/history", { method: "DELETE" }); loadHistory(); };
    async function loadFormulas() {
      const formulas = await (await fetch("/api/formulas")).json();
      $("formula-list").innerHTML = "";
      for (const formula of formulas) {
        const box = document.createElement("article");
        box.style.marginTop = "1rem";
        box.innerHTML = "<strong>" + formula.name + "</strong><p class='muted'>" + formula.about + "</p><p>" + formula.rule + "</p>";
        const fields = {};
        for (const key of formula.fields) {
          const input = document.createElement("input");
          input.placeholder = key;
          input.setAttribute("aria-label", key);
          input.style.marginTop = ".4rem";
          fields[key] = input;
          box.appendChild(input);
        }
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Calculate";
        button.style.marginTop = ".6rem";
        button.onclick = async () => {
          const values = {};
          for (const [key, input] of Object.entries(fields)) values[key] = input.value;
          render(await (await fetch("/api/solve", { method: "POST", body: JSON.stringify({ mode: "formula", formula: formula.id, values }) })).json());
        };
        box.appendChild(button);
        $("formula-list").appendChild(box);
      }
    }
  </script>
</body>
</html>
"""


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:
        return

    def send_json(self, data, status: int = 200) -> None:
        raw = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:  # noqa: N802
        path = urlparse(self.path).path
        if path == "/":
            raw = PAGE.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return
        if path == "/api/help":
            raw = HELP.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return
        if path == "/api/history":
            self.send_json(load_history())
            return
        if path == "/api/formulas":
            self.send_json([
                {"id": item["id"], "category": item["category"], "name": item["name"], "rule": item["rule"], "about": item["about"], "fields": item["fields"]}
                for item in FORMULAS
            ])
            return
        self.send_json({"ok": False, "error": "Not found."}, 404)

    def do_POST(self) -> None:  # noqa: N802
        if urlparse(self.path).path != "/api/solve":
            self.send_json({"ok": False, "error": "Not found."}, 404)
            return
        length = int(self.headers.get("Content-Length") or "0")
        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
        except json.JSONDecodeError:
            self.send_json({"ok": False, "error": "The request was not valid JSON."}, 400)
            return
        answer = solve_request(payload)
        if answer.ok:
            save_history({"mode": payload.get("mode"), "input": payload.get("input") or payload.get("formula"), "answer": answer.answer})
        self.send_json(answer.as_dict())

    def do_DELETE(self) -> None:  # noqa: N802
        if urlparse(self.path).path != "/api/history":
            self.send_json({"ok": False, "error": "Not found."}, 404)
            return
        clear_history()
        self.send_json([])


def serve(port: int = 8765) -> None:
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Solver is on http://127.0.0.1:{port}")
    server.serve_forever()


def expect(label: str, payload: dict, piece: str) -> None:
    answer = solve_request(payload)
    if not answer.ok or piece not in answer.answer:
        raise SystemExit(f"{label} failed: {answer}")


def self_test() -> None:
    expect("fraction", {"mode": "calculate", "input": "1/2+1/3"}, "5/6")
    expect("sum", {"mode": "calculate", "input": "2+3"}, "5")
    expect("degrees", {"mode": "calculate", "input": "sin(30)", "angle": "deg"}, "1/2")
    expect("tangent", {"mode": "calculate", "input": "tan(90)", "angle": "deg"}, "undefined")
    expect("linear", {"mode": "solve", "input": "2*x+3=11"}, "x = 4")
    expect("quadratic", {"mode": "solve", "input": "x^2-5*x+6=0"}, "x = 2")
    expect("sqrt", {"mode": "solve", "input": "sqrt(x)=4"}, "16")
    expect("power", {"mode": "solve", "input": "2^x=8"}, "3")
    expect("absolute", {"mode": "solve", "input": "abs(x)=2"}, "2")
    factored = solve_request({"mode": "factor", "input": "x^2-5*x+6"})
    if not factored.ok or "(x - 2)" not in factored.answer or "(x - 3)" not in factored.answer:
        raise SystemExit(f"factor failed: {factored}")
    expect("squares", {"mode": "factor", "input": "x^2-y^2"}, "(x - y)*(x + y)")
    expect("integer", {"mode": "factor", "input": "84"}, "2^2")
    expect("derivative", {"mode": "derivative", "input": "x^3+2*x"}, "3*x^2 + 2")
    expect("integral", {"mode": "integral", "input": "x^2"}, "x^3/3")
    expect("matrix", {"mode": "matrix", "input": "[[1, 2], [3, 4]]", "op": "det"}, "-2")
    expect("work", {"mode": "word", "input": "If 6 men can complete a work in 10 days, how many days will 15 men take?"}, "4 days")
    expect("speed", {"mode": "word", "input": "A train travels 120 km in 2 hours. What is its speed?"}, "60 km/h")
    expect("percent", {"mode": "word", "input": "What is 20 percent of 80?"}, "16")
    identity = solve_request({"mode": "solve", "input": "2+3=5"})
    if not identity.ok or "true" not in identity.answer.lower():
        raise SystemExit(f"identity failed: {identity}")
    print("All solver checks passed.")


def main() -> None:
    import sys

    if "--test" in sys.argv:
        self_test()
        return
    if "--serve" in sys.argv:
        port = 8765
        if "--port" in sys.argv:
            port = int(sys.argv[sys.argv.index("--port") + 1])
        serve(port)
        return
    try:
        command_line()
    except (EOFError, KeyboardInterrupt):
        print()


if __name__ == "__main__":
    main()
