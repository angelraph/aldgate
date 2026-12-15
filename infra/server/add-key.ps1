# Let this laptop's Aldgate key log in to the server. Asks for the root password once.
$ip = "91.90.80.176"
$pub = (Get-Content "$env:USERPROFILE\.ssh\aldgate_oracle.pub" -Raw).Trim()
ssh -o StrictHostKeyChecking=accept-new "root@$ip" "mkdir -p ~/.ssh && chmod 700 ~/.ssh && grep -qxF '$pub' ~/.ssh/authorized_keys 2>/dev/null || echo '$pub' >> ~/.ssh/authorized_keys; chmod 600 ~/.ssh/authorized_keys && echo KEY-ADDED"
