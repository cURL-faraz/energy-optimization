# References

## Linear programming and the simplex method
1. Dantzig, G. B. (1963). *Linear Programming and Extensions*. Princeton University Press.
2. Bertsimas, D., & Tsitsiklis, J. N. (1997). *Introduction to Linear Optimization*. Athena Scientific.
   (Standard form, basic feasible solutions, primal and dual simplex, duality, degeneracy.)
3. Hillier, F. S., & Lieberman, G. J. *Introduction to Operations Research*. McGraw-Hill (any recent edition).
   (Tabular simplex, artificial variables / Phase I, sensitivity analysis and shadow prices.)
4. Bland, R. G. (1977). New finite pivoting rules for the simplex method.
   *Mathematics of Operations Research*, 2(2), 103–107. (Anti-cycling pivot rule used in `src/simplex.py`.)

## Solver
5. Huangfu, Q., & Hall, J. A. J. (2018). Parallelizing the dual revised simplex method.
   *Mathematical Programming Computation*, 10, 119–142. (HiGHS dual revised simplex.)
6. Virtanen, P., et al. (2020). SciPy 1.0: Fundamental algorithms for scientific computing in Python.
   *Nature Methods*, 17, 261–272.
7. SciPy documentation, `scipy.optimize.linprog` (methods `highs-ds`, `highs-ipm`; result fields
   `eqlin`, `ineqlin`, `lower`, `upper` marginals). https://docs.scipy.org/doc/scipy/reference/generated/scipy.optimize.linprog.html
8. HiGHS — high performance software for linear optimization. https://highs.dev

## Presentation software
9. Reveal.js — https://revealjs.com
10. KaTeX — https://katex.org
11. Plotly.js — https://plotly.com/javascript/

## Data
All demand, solar and price profiles are **synthetic and illustrative**, generated deterministically by
`src/data.py`. They are not taken from any market, utility or measurement source, and no such source is
claimed.
