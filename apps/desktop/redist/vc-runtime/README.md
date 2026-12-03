# Microsoft Visual C++ runtime (x64)

The bundled PostgreSQL (`postgres.exe`, `initdb.exe` and their libraries) is built with Visual C++
and needs `vcruntime140.dll`, `vcruntime140_1.dll` and `msvcp140.dll`. A Windows PC without the
"Microsoft Visual C++ Redistributable" installed does not have them, and the database then fails
to start ("initdb: program postgres ... was not the same version as initdb").

These three files are copied next to the PostgreSQL programs (app-local deployment, which the
Visual C++ redistributable licence allows). They are version 14.51.36231, taken from the
`msvc-runtime` wheel on PyPI; each carries a valid Microsoft Authenticode signature (checked
before adding them).
