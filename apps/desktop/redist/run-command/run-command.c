// Stand-in for CMD.EXE, used by the desktop app's PostgreSQL.
//
// When PostgreSQL starts on Windows it checks its own version by running `"postgres.exe" -V`
// through _popen, which starts %COMSPEC% /c <command>. Some PCs have CMD.EXE turned off by an
// administrator, and then PostgreSQL refuses to start. The app sets COMSPEC to this program,
// which runs the command directly. Only "program arguments" commands are supported: no
// redirection, pipes or built-in CMD commands.
//
// Build (Visual Studio x64 prompt): cl /nologo /O1 /MT /W4 run-command.c

#include <windows.h>
#include <wchar.h>

int wmain(void) {
  wchar_t *line = GetCommandLineW();
  wchar_t *start = wcsstr(line, L" /c ");
  if (start == NULL) start = wcsstr(line, L" /C ");
  if (start == NULL) return 1;
  start += 4;
  while (*start == L' ') start++;

  size_t length = wcslen(start);
  wchar_t *command = (wchar_t *)HeapAlloc(GetProcessHeap(), 0, (length + 1) * sizeof(wchar_t));
  if (command == NULL) return 1;
  wcscpy_s(command, length + 1, start);

  // Like CMD.EXE: a command wrapped in an extra pair of quotes ("\"prog\" args") loses that pair.
  if (length >= 2 && command[0] == L'"' && command[1] == L'"') {
    wchar_t *last = wcsrchr(command, L'"');
    if (last != NULL && last != command) {
      memmove(last, last + 1, (wcslen(last + 1) + 1) * sizeof(wchar_t));
      memmove(command, command + 1, wcslen(command) * sizeof(wchar_t));
    }
  }

  STARTUPINFOW startup;
  ZeroMemory(&startup, sizeof startup);
  startup.cb = sizeof startup;
  startup.dwFlags = STARTF_USESTDHANDLES;
  startup.hStdInput = GetStdHandle(STD_INPUT_HANDLE);
  startup.hStdOutput = GetStdHandle(STD_OUTPUT_HANDLE);
  startup.hStdError = GetStdHandle(STD_ERROR_HANDLE);
  PROCESS_INFORMATION process;
  if (!CreateProcessW(NULL, command, NULL, NULL, TRUE, 0, NULL, NULL, &startup, &process)) return 9009;
  CloseHandle(process.hThread);
  WaitForSingleObject(process.hProcess, INFINITE);
  DWORD code = 1;
  GetExitCodeProcess(process.hProcess, &code);
  CloseHandle(process.hProcess);
  return (int)code;
}
