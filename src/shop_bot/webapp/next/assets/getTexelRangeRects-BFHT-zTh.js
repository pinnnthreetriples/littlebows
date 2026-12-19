import{Fr as e,Ur as t,kn as n}from"./main-C8HhfXOs.js";var r={name:`texture-bit`,vertex:{header:`

        struct TextureUniforms {
            uTextureMatrix:mat3x3<f32>,
        }

        @group(2) @binding(2) var<uniform> textureUniforms : TextureUniforms;
        `,main:`
            uv = (textureUniforms.uTextureMatrix * vec3(uv, 1.0)).xy;
        `},fragment:{header:`
            @group(2) @binding(0) var uTexture: texture_2d<f32>;
            @group(2) @binding(1) var uSampler: sampler;


        `,main:`
            outColor = textureSample(uTexture, uSampler, vUV);
        `}},i={name:`texture-bit`,vertex:{header:`
            uniform mat3 uTextureMatrix;
        `,main:`
            uv = (uTextureMatrix * vec3(uv, 1.0)).xy;
        `},fragment:{header:`
        uniform sampler2D uTexture;


        `,main:`
            outColor = texture(uTexture, vUV);
        `}};function a(e,n){for(let r in e.attributes){let i=e.attributes[r],a=n[r];a?(i.format!=null||(i.format=a.format),i.offset!=null||(i.offset=a.offset),i.instance!=null||(i.instance=a.instance)):i.format||t(`Attribute ${r} is not present in the shader, but is present in the geometry. Unable to infer attribute details.`)}o(e)}function o(t){let{buffers:n,attributes:r}=t,i={},a={};for(let e in n){let t=n[e];i[t.uid]=0,a[t.uid]=0}for(let t in r){let n=r[t];i[n.buffer.uid]+=e(n.format).stride}for(let t in r){let n=r[t];n.stride!=null||(n.stride=i[n.buffer.uid]),n.start!=null||(n.start=a[n.buffer.uid]),a[n.buffer.uid]+=e(n.format).stride}}var s=[];s[n.NONE]=void 0,s[n.DISABLED]={stencilWriteMask:0,stencilReadMask:0},s[n.RENDERING_MASK_ADD]={stencilFront:{compare:`equal`,passOp:`increment-clamp`},stencilBack:{compare:`equal`,passOp:`increment-clamp`}},s[n.RENDERING_MASK_REMOVE]={stencilFront:{compare:`equal`,passOp:`decrement-clamp`},stencilBack:{compare:`equal`,passOp:`decrement-clamp`}},s[n.MASK_ACTIVE]={stencilWriteMask:0,stencilFront:{compare:`equal`,passOp:`keep`},stencilBack:{compare:`equal`,passOp:`keep`}},s[n.INVERSE_MASK_ACTIVE]={stencilWriteMask:0,stencilFront:{compare:`not-equal`,passOp:`keep`},stencilBack:{compare:`not-equal`,passOp:`keep`}};function c(e,t,n,r,i){if(e=Math.max(0,e),t=Math.min(t,n*r),e>=t)return 0;let a=Math.floor(e/n),o=e-a*n,s=Math.floor(t/n),c=t-s*n;if(a===s)return i[0].set(o,a,c-o,1),1;let l=0,u=a;return o>0&&(i[l++].set(o,a,n-o,1),u++),s>u&&i[l++].set(0,u,n,s-u),c>0&&i[l++].set(0,s,c,1),l}export{i as a,r as i,s as n,a as r,c as t};