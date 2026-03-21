import { useState } from "react";
import { trpc } from "@/utils/trpc";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export default function Home() {
  const [token, setToken] = useState("");
  const queryClient = useQueryClient();

  const { data: users } = useQuery(trpc.github.list.queryOptions());

  const save = useMutation(trpc.github.save.mutationOptions({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: trpc.github.list.queryOptions().queryKey }),
  }));

  const del = useMutation(trpc.github.delete.mutationOptions({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: trpc.github.list.queryOptions().queryKey }),
  }));

  return (
    <div style={{ padding: 32 }}>
      <h1>GitHub 账户信息</h1>
      <input
        placeholder="输入 GitHub Personal Token"
        value={token}
        onChange={e => setToken(e.target.value)}
        style={{ width: 400, marginRight: 8 }}
      />
      <button onClick={() => save.mutate({ token })}>获取并保存</button>

      <table style={{ marginTop: 24, width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th>ID</th><th>用户名</th><th>姓名</th><th>邮箱</th><th>Bio</th><th>操作</th>
          </tr>
        </thead>
        <tbody>
          {users?.map(u => (
            <tr key={u.id}>
                <td style={{ textAlign: "left" }}>{u.id}</td>
                <td style={{ textAlign: "left" }}>{u.githubId}</td>
                <td style={{ textAlign: "left" }}>{u.login}</td>
                <td style={{ textAlign: "left" }}>{u.name}</td>
                <td style={{ textAlign: "left" }}>{u.email}</td>
                <td style={{ textAlign: "left" }}>{u.bio}</td>
                <td style={{ textAlign: "left" }}><button onClick={() => del.mutate({ id: u.id })}>删除</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}