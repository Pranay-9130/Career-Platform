"""Security/resource smoke checks against actual Docker containers on the staging runner."""
import asyncio
from main import execute


async def main():
    programs = {
        "python": "print(sum(map(int,input().split())))",
        "javascript": "console.log(require('fs').readFileSync(0,'utf8').trim().split(/\\s+/).map(Number).reduce((a,b)=>a+b,0))",
        "java": "import java.util.*; public class Main { public static void main(String[] args) { Scanner s=new Scanner(System.in); System.out.println(s.nextInt()+s.nextInt()); }}",
        "c": "#include <stdio.h>\nint main(void){int a,b;scanf(\"%d%d\",&a,&b);printf(\"%d\",a+b);}",
        "cpp": "#include <iostream>\nint main(){int a,b;std::cin>>a>>b;std::cout<<a+b;}",
    }
    for language, code in programs.items():
        status, output = await execute(language, code, "2 4\n")
        assert status == "completed" and output.strip() == "6", (language, status, output[:100])
    status, output = await execute("python", "import socket\ns=socket.socket();s.settimeout(1)\ntry: s.connect(('1.1.1.1',443));print('network')\nexcept OSError: print('isolated')", "")
    assert status == "completed" and output.strip() == "isolated"
    status, output = await execute("python", "import os\nprint(os.getuid()); print(os.path.exists('/var/run/docker.sock'))", "")
    assert status == "completed" and output.splitlines() == ["65532", "False"]
    status, _ = await execute("python", "while True: pass", "")
    assert status == "timeout"
    status, _ = await execute("python", "x=bytearray(900*1024*1024); print(len(x))", "")
    assert status in ("runtime_error", "timeout")
    status, _ = await execute("python", "print('x'*20000)", "")
    assert status == "output_limit"
    print("Runner passed all language, network, UID, Docker socket, deadline, memory and output-limit checks.")


if __name__ == "__main__":
    asyncio.run(main())
